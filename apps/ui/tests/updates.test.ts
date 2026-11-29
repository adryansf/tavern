import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

const base = {
  status: "up-to-date",
  currentVersion: "1.0.0",
  version: null,
  percent: null,
  releaseUrl: null,
  manualReason: null,
  error: null,
  lastCheckedAt: null,
  prefs: { autoCheck: true, beta: false },
};

describe("estado das atualizações na interface", () => {
  it("fora do desktop não faz nada e as ações não estouram", async () => {
    vi.stubGlobal("window", {});
    const mod = await import("../src/lib/updates.ts");
    expect(() => mod.startUpdates()).not.toThrow();
    await expect(mod.updates.check()).resolves.toBeUndefined();
    await expect(mod.updates.install()).resolves.toBeUndefined();
  });

  it("escuta o processo principal uma vez e engole falhas da ponte", async () => {
    let push: ((s: unknown) => void) | null = null;
    const bridge = {
      get: vi.fn(async () => base),
      check: vi.fn(async () => {
        throw new Error("ipc down");
      }),
      install: vi.fn(async () => true),
      download: vi.fn(async () => true),
      setPrefs: vi.fn(async (patch: object) => ({ ...base, prefs: { ...base.prefs, ...patch } })),
      onChange: vi.fn((cb: (s: unknown) => void) => {
        push = cb;
        return () => {};
      }),
      onShow: vi.fn(() => () => {}),
    };
    vi.stubGlobal("window", { tavern: { desktop: true, updates: bridge } });
    const mod = await import("../src/lib/updates.ts");
    mod.startUpdates();
    mod.startUpdates();
    expect(bridge.onChange).toHaveBeenCalledOnce();
    expect(bridge.get).toHaveBeenCalledOnce();
    await expect(mod.updates.check()).resolves.toBeUndefined();
    await mod.updates.setPrefs({ beta: true });
    expect(bridge.setPrefs).toHaveBeenCalledWith({ beta: true });
    expect(push).toBeTypeOf("function");
  });
});
