import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Vault, VaultError, plainBox, type SecretBox, type VaultHeader } from "@tavern/core";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store, mask } from "../src/store.ts";
import { buildAccountConfig } from "../src/config.ts";

const base = { nick: "Ash", token: "tok_aaaaaaaaaaaaaaaaaaaa", device_id: "dev-12345678" };
let store: Store;
beforeEach(() => {
  store = new Store(":memory:", plainBox);
});
afterEach(() => {
  store._db.close();
  vi.unstubAllEnvs();
});

it("merges options and preserves autoincrement ids", () => {
  const id = store.addAccount(base);
  expect(store.getAccount(id)).toMatchObject({ enabled: true });
  store.updateAccount(id, { options: { auto_catch: false } });
  store.updateAccount(id, { options: { auto_potion: false } });
  expect(store.getAccount(id)).toMatchObject({
    options: { auto_catch: false, auto_potion: false },
  });
  store.deleteAccount(id);
  expect(store.getAccount(id)).toBeNull();
  expect(store.addAccount(base)).toBeGreaterThan(id);
});
it("preserves token status on renewal and resets it on reimport", () => {
  const id = store.addAccount(base);
  store.setTokenStatus(id, "invalid", "venceu");
  store.setToken(id, "renewed");
  expect(store.getAccount(id)?.token_status).toBe("invalid");
  store.updateAccount(id, { token: "user" });
  expect(store.getAccount(id)?.token_status).toBe("unknown");
});
it("masks short and long secrets", () => {
  expect(["", "abc", "0123456789abcdef"].map((s) => mask(s))).toEqual(["", "…", "…cdef"]);
});
it("validates stored account config", () => {
  const row = { id: 3, ...base };
  expect(buildAccountConfig(row)).toMatchObject({
    index: 3,
    autoCatch: true,
    autoPotion: false,
    autoBallRestock: false,
    ballPriority: [1, 2, 3, 4],
  });
});
it.skipIf(process.platform === "win32")("creates a private database file", () => {
  const dir = mkdtempSync(join(tmpdir(), "idle-store-"));
  try {
    const path = join(dir, "app.db"),
      s = new Store(path, plainBox);
    s._db.close();
    expect(statSync(path).mode & 0o777).toBe(0o600);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
it("binds every secret to its slot", () => {
  const box: SecretBox = {
    seal: (s, aad) => `v1.${aad}/${s}`,
    open: (s, aad) => {
      const prefix = "v1." + aad + "/";
      if (!s.startsWith(prefix)) throw Error("slot");
      return s.slice(prefix.length);
    },
  };
  store.secrets = box;
  const id = store.addAccount(base);
  expect(store._db.get("SELECT * FROM accounts")).toMatchObject({
    token: `v1.account:${id}:token/${base.token}`,
    device_id: `v1.account:${id}:device_id/${base.device_id}`,
  });
  store.setToken(id, "new");
  expect(store.getAccount(id)?.token).toBe("new");
  for (const k of ["discord_webhook", "telegram_bot_token"]) {
    store.setSetting(k, "secret");
    expect(store._db.get("SELECT value FROM settings WHERE key=?", [k])?.value).toBe(
      "v1.setting:" + k + "/secret",
    );
    expect(store.getSetting(k)).toBe("secret");
  }
  store.secrets = {
    ...box,
    seal: () => {
      throw Error("locked");
    },
  };
  expect(() => store.addAccount(base)).toThrow("locked");
  expect(store.countAccounts()).toBe(1);
});
it("allows setTokenStatus while the vault is locked", async () => {
  let header: VaultHeader | null = null;
  const vault = new Vault({ loadHeader: () => header, saveHeader: (h) => (header = h) });
  await vault.initialize("senha-forte-123");
  const s = new Store(":memory:", vault);
  try {
    const id = s.addAccount(base);
    vault.lock();
    expect(() => s.setTokenStatus(id, "ok", "")).not.toThrow();
    expect(() => s.setToken(id, "new_tok")).toThrow(VaultError);
    await vault.unlock("senha-forte-123");
    expect(s.getAccount(id)).toMatchObject({ token: base.token, token_status: "ok" });
  } finally {
    s._db.close();
  }
});
it("handles nullish optional fields in addNotification", () => {
  const nid = store.addNotification(null as unknown as string, undefined as unknown as string);
  expect(store.listNotifications().items[0]).toMatchObject({ id: nid, title: "", message: "" });
});

it("o fuso do relatório segue o fuso do sistema até a pessoa escolher outro", async () => {
  const { Store } = await import("../src/store.ts");
  const { systemTimeZone } = await import("../src/config.ts");
  const { plainBox } = await import("@tavern/core");
  const store = new Store(":memory:", plainBox);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  expect(systemTimeZone()).toBe(tz);
  expect(store.getSetting("report_tz")).toBe(""); // vazio = segue o sistema
  expect(store.reportTz()).toBe(tz);
  store.setSetting("report_tz", "Europe/Lisbon");
  expect(store.reportTz()).toBe("Europe/Lisbon");
  store.setSetting("report_tz", ""); // "Usar o fuso do computador"
  expect(store.reportTz()).toBe(tz);
});

it("one device id for every account: adopts an existing one and unifies the rest", () => {
  const a = store.addAccount(base);
  const b = store.addAccount({ ...base, nick: "Misty", device_id: "dev-outro-99" });
  expect(store.sharedDeviceId("dev-ignorado-1")).toBe("dev-12345678"); // a conta mais antiga manda
  expect(store.applySharedDeviceId()).toEqual([b]);
  expect([store.getAccount(a)!.device_id, store.getAccount(b)!.device_id]).toEqual(["dev-12345678", "dev-12345678"]);
  expect(store.getAccount(b)!.token_status).toBe("unknown"); // trocar o aparelho não mexe no estado do token
  expect(store.applySharedDeviceId("dev-novo-1234")).toEqual([a, b]);
  expect(store.sharedDeviceId()).toBe("dev-novo-1234");
  expect(() => store.applySharedDeviceId("inválido!")).toThrow();
});

it("without accounts, the shared device id is the preferred one or a new one", () => {
  expect(store.sharedDeviceId("dev-do-jogo-1")).toBe("dev-do-jogo-1");
  const fresh = new Store(":memory:", plainBox);
  expect(fresh.sharedDeviceId("x")).toMatch(/^[0-9a-f-]{36}$/);
  fresh._db.close();
});
