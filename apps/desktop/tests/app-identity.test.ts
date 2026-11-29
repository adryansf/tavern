import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("electron");
});

async function load() {
  const menus: any[] = [];
  vi.doMock("electron", () => ({
    Menu: { buildFromTemplate: vi.fn((t: any) => (menus.push(t), { template: t })) },
    nativeImage: {
      createFromPath: vi.fn((p: string) => ({ path: p, isEmpty: () => false, setTemplateImage: vi.fn() })),
      createEmpty: vi.fn(() => ({ empty: true })),
    },
  }));
  return { mod: await import("../src/app-identity.ts"), menus };
}

describe("app-identity", () => {
  it("escolhe o ícone de bandeja por plataforma e só monta menu no macOS", async () => {
    const { mod, menus } = await load();
    const mac = mod.trayImage("/t", "darwin") as any;
    expect(mac.path).toBe(join("/t", "trayTemplate.png"));
    expect(mac.setTemplateImage).toHaveBeenCalledWith(true);
    expect((mod.trayImage("/t", "win32") as any).path).toBe(join("/t", "tray.ico"));
    expect((mod.trayImage("/t", "linux") as any).path).toBe(join("/t", "tray.png"));

    expect(mod.applicationMenu("linux")).toBeNull();
    expect(mod.applicationMenu("win32")).toBeNull();
    mod.applicationMenu("darwin");
    const roles = menus[0].flatMap((m: any) => m.submenu.map((i: any) => i.role)).filter(Boolean);
    expect(roles).toEqual(expect.arrayContaining(["copy", "paste", "selectAll", "quit"]));
  });

  it("põe 'Verificar atualizações…' no menu do app só quando há atualizador", async () => {
    const { mod } = await load();
    const labels = (t: any[]) => t[0].submenu.map((i: any) => i.label);
    expect(labels(mod.applicationMenuTemplate())).not.toContain("Verificar atualizações…");
    const onCheckUpdates = vi.fn();
    const appMenu = mod.applicationMenuTemplate({ onCheckUpdates })[0] as any;
    const item = appMenu.submenu.find((i: any) => i.label === "Verificar atualizações…");
    expect(item).toBeTruthy();
    item.click();
    expect(onCheckUpdates).toHaveBeenCalledOnce();
  });
});
