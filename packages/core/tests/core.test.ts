import { describe, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";
import {
  ConnectionClosedError, DeltaEncoder, DirectSocket, HttpError, Router, Vault, fmtThousands, isSealed, pyRound,
  type VaultHeader,
} from "../src/index.ts";

describe("py helpers", () => {
  it("rounds half to even like Python", () => {
    expect(pyRound(2.5)).toBe(2);
    expect(pyRound(3.5)).toBe(4);
    expect(pyRound(-2.5)).toBe(-2);
    expect(pyRound(1.234, 2)).toBe(1.23);
  });
  it("formats thousands", () => {
    expect(fmtThousands(1234567)).toBe("1,234,567");
    expect(fmtThousands(-1000)).toBe("-1,000");
  });
});

describe("router", () => {
  it("matches params, 404, 405 and HttpError", async () => {
    const r = new Router();
    r.get("/api/accounts/:id", (q) => ({ id: q.params.id }));
    r.post("/api/fail", () => {
      throw new HttpError(409, "conflict");
    });
    expect((await r.handle({ method: "GET", path: "/api/accounts/3" })).body).toEqual({ id: "3" });
    expect((await r.handle({ method: "GET", path: "/nope" })).status).toBe(404);
    expect((await r.handle({ method: "POST", path: "/api/accounts/3" })).status).toBe(405);
    const res = await r.handle({ method: "POST", path: "/api/fail" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ detail: "conflict" });
  });

  it("logs unexpected errors (500) and answers 400 for a malformed path parameter", async () => {
    const r = new Router();
    r.get("/api/boom", () => {
      throw new TypeError("kaboom");
    });
    r.get("/api/items/:name", (q) => ({ name: q.params.name }));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const res = await r.handle({ method: "GET", path: "/api/boom" });
      expect(res.status).toBe(500);
      expect(err).toHaveBeenCalled();
      expect(String(err.mock.calls[0]![0])).toContain("GET /api/boom");
      expect(err.mock.calls[0]!.some((a) => a instanceof TypeError)).toBe(true);
    } finally {
      err.mockRestore();
    }
    expect((await r.handle({ method: "GET", path: "/api/items/%E0" })).status).toBe(400);
    expect((await r.handle({ method: "GET", path: "/api/items/a%20b" })).body).toEqual({ name: "a b" });
  });
});

describe("delta encoder", () => {
  it("emits only changed entries", () => {
    const d = new DeltaEncoder<{ v: number }>();
    expect(d.encode([["a", { v: 1 }], ["b", { v: 1 }]])!.upsert).toEqual({ a: { v: 1 }, b: { v: 1 } });
    expect(d.encode([["a", { v: 1 }], ["b", { v: 1 }]])).toBeNull();
    const m = d.encode([["a", { v: 2 }]])!;
    expect(m.upsert).toEqual({ a: { v: 2 } });
    expect(m.remove).toEqual(["b"]);
  });
});

describe("vault", () => {
  it("initializes, locks, unlocks and rejects wrong password", async () => {
    let header: VaultHeader | null = null;
    const v = new Vault({ loadHeader: () => header, saveHeader: (h) => (header = h) });
    expect(v.status()).toBe("uninitialized");
    await v.initialize("correct horse battery");
    const sealed = v.seal("token-123", "acc:1:token");
    expect(isSealed(sealed)).toBe(true);
    expect(sealed).not.toContain("token-123");
    v.lock();
    expect(v.status()).toBe("locked");
    await expect(v.unlock("wrong password!")).rejects.toThrow();
    await v.unlock("correct horse battery");
    expect(v.open(sealed, "acc:1:token")).toBe("token-123");
    expect(() => v.open(sealed, "acc:2:token")).toThrow(); // AAD binds the value to its slot
    await v.changePassword("correct horse battery", "another long one");
    v.lock();
    await v.unlock("another long one");
    expect(v.open(sealed, "acc:1:token")).toBe("token-123");
  });
});

describe("vault key keeper", () => {
  const mem = () => {
    let header: VaultHeader | null = null;
    return { loadHeader: () => header, saveHeader: (h: VaultHeader) => void (header = h) };
  };

  it("a failing keeper.load falls back to the password instead of throwing", async () => {
    let cleared = false;
    const keeper = {
      available: () => true,
      save: () => {},
      load: async (): Promise<Uint8Array | null> => {
        throw new Error("decryptString failed");
      },
      clear: () => void (cleared = true),
    };
    const v = new Vault(mem(), keeper);
    await v.initialize("correct horse battery", { remember: true });
    v.lock();
    await expect(v.unlockFromKeeper()).resolves.toBe(false);
    expect(cleared).toBe(true);
    expect(v.status()).toBe("locked");
  });

  it("a failing keeper.save does not leave the vault half-unlocked", async () => {
    const events: string[] = [];
    const keeper = { available: () => true, save: () => Promise.reject(new Error("keyring")), load: () => null, clear: () => {} };
    const v = new Vault(mem(), keeper);
    v.onChange((s) => events.push(s));
    await v.initialize("correct horse battery", { remember: true });
    v.lock();
    await v.unlock("correct horse battery", { remember: true });
    expect(v.status()).toBe("unlocked");
    expect(events.at(-1)).toBe("unlocked");
  });

  it("logging in without 'remember' forgets the stored key; lock() does not zero the keeper's copy", async () => {
    let saved: Uint8Array | null = null;
    const keeper = { available: () => true, save: (d: Uint8Array) => void (saved = d), load: () => saved, clear: () => void (saved = null) };
    const v = new Vault(mem(), keeper);
    await v.initialize("correct horse battery");
    v.lock();
    await v.unlock("correct horse battery", { remember: true });
    v.lock();
    expect(await v.unlockFromKeeper()).toBe(true);
    v.lock();
    expect(await v.unlockFromKeeper()).toBe(true); // keeper buffer survived the previous lock()
    v.lock();
    await v.unlock("correct horse battery", { remember: false });
    expect(saved).toBeNull();
    v.lock();
    expect(await v.unlockFromKeeper()).toBe(false);
  });
});

describe("direct socket", () => {
  it("sends, receives and reports the close code", async () => {
    const wss = new WebSocketServer({ port: 0 });
    const port = (wss.address() as { port: number }).port;
    wss.on("connection", (ws) => {
      ws.on("message", (m) => {
        ws.send(`echo:${m}`);
        ws.close(4001, "login externo");
      });
    });
    const s = await DirectSocket.connect(`ws://127.0.0.1:${port}`, { pingInterval: 0 });
    await s.send("hello");
    const it = s.messages();
    expect((await it.next()).value).toBe("echo:hello");
    const err = await it.next().catch((e) => e);
    expect(err).toBeInstanceOf(ConnectionClosedError);
    expect(err.code).toBe(4001);
    wss.close();
  });
});
