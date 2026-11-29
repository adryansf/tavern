import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

async function load(status: number) {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  vi.stubGlobal("navigator", { languages: ["pt-BR"], language: "pt-BR" });
  vi.stubGlobal("window", { tavern: { setLang: vi.fn() } });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "locked" }), { status })));
  return import("../src/lib/admin.ts");
}

describe("cofre trancado", () => {
  it("uma resposta 423 avisa os ouvintes (a tela da senha volta) e vira AuthError", async () => {
    const admin = await load(423);
    const locked = vi.fn();
    const off = admin.onVaultLocked(locked);
    await expect(admin.call("GET", "/api/accounts")).rejects.toBeInstanceOf(admin.AuthError);
    expect(locked).toHaveBeenCalledTimes(1);
    off();
    await expect(admin.call("GET", "/api/accounts")).rejects.toBeInstanceOf(admin.AuthError);
    expect(locked).toHaveBeenCalledTimes(1);
  });

  it("outros erros não avisam", async () => {
    const admin = await load(500);
    const locked = vi.fn();
    admin.onVaultLocked(locked);
    await expect(admin.call("GET", "/api/accounts")).rejects.toThrow();
    expect(locked).not.toHaveBeenCalled();
  });
});
