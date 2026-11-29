/** createRuntime: monta tudo a partir do HostContext; a API só abre com o cofre destrancado. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Hub, Vault, type VaultHeader } from "@tavern/core";
import { pokeidle } from "../src/index.ts";
import { TestClient } from "./helpers/client.ts";

const dataDir = mkdtempSync(join(tmpdir(), "pokeidle-rt-"));
process.env.SESSION_FILE = join(dataDir, "session_state.json");

describe("runtime", () => {
  it("builds the router, gates on the vault and publishes hub topics", async () => {
    let header: VaultHeader | null = null;
    const vault = new Vault({ loadHeader: () => header, saveHeader: (h) => (header = h) });
    const hub = new Hub();
    const rt: any = await pokeidle.create({ dataDir, vault, hub, browser: null, appVersion: "2.0.0" });
    expect(pokeidle.id).toBe("pokeidle");
    const c = new TestClient(rt.router);
    expect((await c.get("/api/telemetry")).status).toBe(423);
    await expect(rt.start()).rejects.toThrow("locked");

    expect((await c.post("/api/auth/setup", { json: { password: "senha-forte-123" } })).status).toBe(200);
    const snap = (await c.get("/api/telemetry")).body;
    expect(snap.type).toBe("snapshot");
    expect(snap.accounts).toEqual([]);
    expect((await c.get("/api/accounts")).status).toBe(200);

    await rt.start();
    await rt.start(); // idempotente
    expect(rt.running).toBe(true);
    const got: any[] = [];
    const off = hub.subscribe("telemetry", (m) => got.push(m));
    expect(got[0]?.type).toBe("snapshot"); // snapshot inicial na inscrição
    const chat: any[] = [];
    const offChat = hub.subscribe("chat", (m) => chat.push(m));
    expect(chat[0]?.type).toBe("init");
    expect(Object.keys(chat[0].messages)).toEqual(["mundo", "comercio", "duvidas"]);
    await new Promise((r) => setTimeout(r, 1200));
    expect(got.length).toBeGreaterThan(1); // publicado a cada intervalo enquanto há inscritos
    off();
    offChat();
    await rt.stop();
    expect(rt.running).toBe(false);
  });

});
