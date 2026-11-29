/**
 * Autenticação do painel com o cofre: a senha do painel é a senha-mestra do Vault.
 * Com o cofre trancado (ou ainda não criado) a API responde 423; "sair" tranca o cofre.
 */
import { describe, expect, it } from "vitest";
import { Router, Vault, type VaultHeader } from "@tavern/core";
import { Auth, registerAuthRoutes } from "../src/auth.ts";
import { Store } from "../src/store.ts";
import { TestClient } from "./helpers/client.ts";

const PW = "senha-forte-123";

function memVault(keeper = false) {
  let header: VaultHeader | null = null;
  let saved: Uint8Array | null = null;
  const k = keeper
    ? { available: () => true, save: (d: Uint8Array) => void (saved = new Uint8Array(d)), load: () => saved, clear: () => void (saved = null) }
    : null;
  return new Vault({ loadHeader: () => header, saveHeader: (h) => (header = h) }, k);
}

function make(o: { keeper?: boolean } = {}) {
  const vault = memVault(o.keeper);
  const store = new Store(":memory:", vault);
  const auth = new Auth(store, vault);
  const router = new Router();
  router.use(auth.middleware());
  registerAuthRoutes(router, auth);
  router.get("/api/accounts", () => ({ accounts: [] }));
  router.get("/api/sprite-atlas", () => ({ cell: 64 }));
  return { c: new TestClient(router), auth, vault };
}

describe("auth sobre o cofre", () => {
  it("first access creates the vault", async () => {
    const { c, vault } = make();
    const st = (await c.get("/api/auth/status")).body;
    expect(st).toMatchObject({ mode: "setup", authenticated: false, passwordSet: false });
    expect((await c.get("/api/accounts")).status).toBe(423);
    expect((await c.get("/api/accounts")).body).toEqual({ detail: "locked" });
    expect((await c.post("/api/auth/setup", { json: { password: "curta" } })).status).toBe(400);
    const r = await c.post("/api/auth/setup", { json: { password: PW } });
    expect(r.status).toBe(200);
    expect(r.headers["set-cookie"]).toBeUndefined();
    expect(vault.status()).toBe("unlocked");
    expect((await c.get("/api/auth/status")).body).toMatchObject({ mode: "login", authenticated: true });
    expect((await c.get("/api/accounts")).status).toBe(200);
    expect((await c.post("/api/auth/setup", { json: { password: PW } })).status).toBe(409);
  });

  it("validates the body (422)", async () => {
    const { c } = make();
    const r = await c.post("/api/auth/setup", { json: {} });
    expect(r.status).toBe(422);
    expect(Array.isArray(r.body.detail)).toBe(true);
    expect((await c.post("/api/auth/login")).status).toBe(422);
  });

  it("logout locks the vault and login unlocks it", async () => {
    const { c, vault } = make();
    await c.post("/api/auth/setup", { json: { password: PW } });
    await c.post("/api/auth/logout");
    expect(vault.status()).toBe("locked");
    expect((await c.get("/api/accounts")).status).toBe(423);
    expect((await c.get("/api/auth/status")).body).toMatchObject({ mode: "login", authenticated: false });
    expect((await c.post("/api/auth/login", { json: { password: "errada" } })).status).toBe(401);
    expect(vault.status()).toBe("locked");
    expect((await c.post("/api/auth/login", { json: { password: PW } })).status).toBe(200);
    expect((await c.get("/api/accounts")).status).toBe(200);
  });

  it("login while unlocked only checks the password", async () => {
    const { c, vault } = make();
    await c.post("/api/auth/setup", { json: { password: PW } });
    expect((await c.post("/api/auth/login", { json: { password: "errada" } })).status).toBe(401);
    expect((await c.post("/api/auth/login", { json: { password: PW } })).status).toBe(200);
    expect(vault.status()).toBe("unlocked");
  });

  it("login is rate limited", async () => {
    const { c, vault } = make();
    await c.post("/api/auth/setup", { json: { password: PW } });
    vault.lock();
    for (let i = 0; i < 10; i++) {
      expect((await c.post("/api/auth/login", { json: { password: "errada" } })).status).toBe(401);
    }
    expect((await c.post("/api/auth/login", { json: { password: PW } })).status).toBe(429);
  });

  it("public routes skip the gate", async () => {
    const { c } = make();
    expect((await c.get("/api/sprite-atlas")).status).toBe(200);
    expect((await c.get("/api/sprite-atlas/")).status).toBe(200);
  });

  it("remember uses the key keeper and status reports canRemember", async () => {
    const { c, vault } = make({ keeper: true });
    expect((await c.get("/api/auth/status")).body.canRemember).toBe(true);
    await c.post("/api/auth/setup", { json: { password: PW, remember: true } });
    vault.lock();
    expect(await vault.unlockFromKeeper()).toBe(true);
  });

  it("changes the password", async () => {
    const { c, vault } = make();
    await c.post("/api/auth/setup", { json: { password: PW } });
    expect((await c.post("/api/auth/password", { json: { current: "errada", new: "nova-senha-123" } })).status).toBe(403);
    expect((await c.post("/api/auth/password", { json: { current: null, new: "nova-senha-123" } })).status).toBe(403);
    expect((await c.post("/api/auth/password", { json: { current: PW, new: "curta" } })).status).toBe(400);
    expect((await c.post("/api/auth/password", { json: { current: PW, new: "nova-senha-123" } })).status).toBe(200);
    vault.lock();
    expect((await c.post("/api/auth/login", { json: { password: PW } })).status).toBe(401);
    expect((await c.post("/api/auth/login", { json: { password: "nova-senha-123" } })).status).toBe(200);
  });

  it("change password needs the vault unlocked", async () => {
    const { c } = make();
    await c.post("/api/auth/setup", { json: { password: PW } });
    await c.post("/api/auth/logout");
    expect((await c.post("/api/auth/password", { json: { current: PW, new: "nova-senha-123" } })).status).toBe(423);
  });
});
