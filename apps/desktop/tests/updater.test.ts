import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHECK_INTERVAL_MS,
  RETRY_BASE_MS,
  STARTUP_DELAY_MS,
  UpdateController,
  detectManualReason,
  isPrerelease,
  isSafeReleaseUrl,
  isUnsupportedMacError,
  releaseUrlFor,
  retryDelay,
  sanitizePrefsPatch,
  updaterIpcHandlers,
  type UpdaterDeps,
} from "../src/updater.ts";

/** Atualizador falso: cada procura chama `onCheck`, que decide quais eventos o "electron-updater" emite. */
class FakeUpdater extends EventEmitter {
  autoDownload = true;
  autoInstallOnAppQuit = true;
  allowPrerelease = false;
  allowDowngrade = true;
  logger: unknown = null;
  checks = 0;
  quitAndInstall = vi.fn();
  onCheck: (u: FakeUpdater) => Promise<unknown> = async () => ({});
  checkForUpdates() {
    this.checks += 1;
    return this.onCheck(this);
  }
}

const silent = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tavern-updater-"));
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

function setup(over: Partial<UpdaterDeps> = {}) {
  const fake = new FakeUpdater();
  const created: Array<"auto" | "manual"> = [];
  const states: string[] = [];
  const deps: UpdaterDeps = {
    isPackaged: true,
    macSigned: true,
    currentVersion: "1.0.0",
    platform: "win32",
    env: {},
    prefsFile: join(dir, "updater.json"),
    createUpdater: (mode) => {
      created.push(mode);
      return fake;
    },
    openExternal: vi.fn(),
    quitSignal: new EventEmitter(),
    onQuitForUpdate: vi.fn(),
    onState: (s) => states.push(s.status),
    log: silent,
    ...over,
  };
  const ctrl = new UpdateController(deps);
  return { ctrl, fake, created, states, deps };
}

/** Faz a procura emitir uma versão nova, progresso e o download pronto (fluxo normal do electron-updater). */
const availableAndDownloaded = (version: string) => async (u: FakeUpdater) => {
  u.emit("checking-for-update");
  u.emit("update-available", { version });
  if (u.autoDownload) {
    u.emit("download-progress", { percent: 42.7 });
    u.emit("update-downloaded", { version });
  }
  return { updateInfo: { version } };
};

describe("updater: regras pequenas", () => {
  it("reconhece versões beta, instalações sem atualização automática e erros do Squirrel.Mac", () => {
    expect(isPrerelease("1.2.0-beta.1")).toBe(true);
    expect(isPrerelease("1.2.0")).toBe(false);
    expect(isPrerelease("1.2.0+build-7")).toBe(false);

    expect(detectManualReason("linux", {})).toBe("linux-package");
    expect(detectManualReason("linux", { APPIMAGE: "/home/x/Tavern.AppImage" })).toBeNull();
    expect(detectManualReason("darwin", {})).toBeNull();
    expect(detectManualReason("win32", {})).toBeNull();

    expect(isUnsupportedMacError("darwin", new Error("Code signature at URL file:///x did not pass validation"))).toBe(true);
    expect(isUnsupportedMacError("darwin", new Error("Cannot update while running on a read-only volume"))).toBe(true);
    expect(isUnsupportedMacError("darwin", new Error("net::ERR_INTERNET_DISCONNECTED"))).toBe(false);
    expect(isUnsupportedMacError("win32", new Error("Code signature invalid"))).toBe(false);
  });

  it("só monta e aceita endereços https de versões do GitHub do Tavern", () => {
    expect(releaseUrlFor("1.2.0")).toBe("https://github.com/adryansf/tavern/releases/tag/v1.2.0");
    expect(releaseUrlFor("v1.3.0-beta.2")).toBe("https://github.com/adryansf/tavern/releases/tag/v1.3.0-beta.2");
    expect(releaseUrlFor("../../evil")).toBe("https://github.com/adryansf/tavern/releases/latest");
    expect(releaseUrlFor(null)).toBe("https://github.com/adryansf/tavern/releases/latest");

    expect(isSafeReleaseUrl("https://github.com/adryansf/tavern/releases/tag/v1.2.0")).toBe(true);
    expect(isSafeReleaseUrl("http://github.com/adryansf/tavern/releases")).toBe(false);
    expect(isSafeReleaseUrl("https://github.com.evil.io/adryansf/tavern/releases")).toBe(false);
    expect(isSafeReleaseUrl("https://github.com/someone/tavern/releases")).toBe(false);
    expect(isSafeReleaseUrl("https://user@github.com/adryansf/tavern/releases")).toBe(false);
    expect(isSafeReleaseUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeReleaseUrl(42)).toBe(false);
  });

  it("espera cada vez mais depois de falhas, até o intervalo normal", () => {
    expect(retryDelay(0)).toBe(CHECK_INTERVAL_MS);
    expect(retryDelay(1)).toBe(RETRY_BASE_MS);
    expect(retryDelay(2)).toBe(RETRY_BASE_MS * 2);
    expect(retryDelay(3)).toBe(RETRY_BASE_MS * 4);
    expect(retryDelay(50)).toBe(CHECK_INTERVAL_MS);
  });

  it("aceita só preferências conhecidas e booleanas", () => {
    expect(sanitizePrefsPatch({ autoCheck: false, beta: true, extra: 1 })).toEqual({ autoCheck: false, beta: true });
    expect(sanitizePrefsPatch({ beta: "yes" })).toBeNull();
    expect(sanitizePrefsPatch([true])).toBeNull();
    expect(sanitizePrefsPatch(null)).toBeNull();
    expect(sanitizePrefsPatch("autoCheck")).toBeNull();
  });
});

describe("updater: ciclo de vida", () => {
  it("em desenvolvimento (não empacotado) fica desligado e nem cria o atualizador", async () => {
    const { ctrl, created } = setup({ isPackaged: false });
    ctrl.start();
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS * 2);
    expect(created).toEqual([]);
    expect(ctrl.state().status).toBe("disabled");
    expect((await ctrl.check()).status).toBe("disabled");
    expect(ctrl.installNow()).toBe(false);
  });

  it("procura pouco depois de abrir, baixa em segundo plano e instala com Reiniciar e atualizar", async () => {
    const { ctrl, fake, created, states, deps } = setup();
    fake.onCheck = availableAndDownloaded("1.1.0");
    ctrl.start();
    expect(created).toEqual(["auto"]);
    expect(fake.autoDownload).toBe(true);
    expect(fake.autoInstallOnAppQuit).toBe(true);
    expect(fake.allowPrerelease).toBe(false);
    expect(fake.allowDowngrade).toBe(false);

    await vi.advanceTimersByTimeAsync(STARTUP_DELAY_MS - 1);
    expect(fake.checks).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(fake.checks).toBe(1);
    expect(states).toEqual(expect.arrayContaining(["checking", "downloading", "downloaded"]));
    const s = ctrl.state();
    expect(s).toMatchObject({ status: "downloaded", version: "1.1.0", percent: 100, manualReason: null, error: null });
    expect(s.lastCheckedAt).not.toBeNull();

    // Pronto para instalar: nada de procurar de novo.
    await ctrl.check();
    expect(fake.checks).toBe(1);

    // O electron-updater (falso aqui) emite "before-quit-for-update" quando vai mesmo instalar e fechar.
    fake.quitAndInstall.mockImplementation(() => (deps.quitSignal as EventEmitter).emit("before-quit-for-update"));
    expect(ctrl.installNow()).toBe(true);
    expect(fake.quitAndInstall).toHaveBeenCalledWith(false, true);
    expect(deps.onQuitForUpdate).toHaveBeenCalledOnce();
  });

  it("quitAndInstall que não faz nada não marca o app como saindo (fechar a janela continua indo para a bandeja)", async () => {
    const { ctrl, fake, deps } = setup();
    fake.onCheck = availableAndDownloaded("1.1.0");
    ctrl.start();
    await ctrl.check();
    // BaseUpdater.quitAndInstall volta sem fazer nada se install() falha (sem instalador, já chamado...).
    fake.quitAndInstall.mockImplementation(() => {});
    expect(ctrl.installNow()).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(deps.onQuitForUpdate).not.toHaveBeenCalled();
    // Uma saída para instalar disparada por outro caminho (ex.: o Squirrel.Mac terminando de validar) marca, sim.
    (deps.quitSignal as EventEmitter).emit("before-quit-for-update");
    expect(deps.onQuitForUpdate).toHaveBeenCalledOnce();
  });

  it("em desenvolvimento nem escuta o aviso de saída para atualizar", () => {
    const { ctrl, deps } = setup({ isPackaged: false });
    ctrl.start();
    expect((deps.quitSignal as EventEmitter).listenerCount("before-quit-for-update")).toBe(0);
  });

  it("guarda o progresso do download em números inteiros", async () => {
    const { ctrl, fake } = setup();
    fake.onCheck = async (u) => {
      u.emit("update-available", { version: "1.1.0" });
      u.emit("download-progress", { percent: 42.7 });
      return {};
    };
    ctrl.start();
    await ctrl.check();
    expect(ctrl.state()).toMatchObject({ status: "downloading", percent: 42, version: "1.1.0" });
    expect(ctrl.installNow()).toBe(false); // ainda não terminou
  });

  it("sem versão nova, fica 'atualizado' e procura de novo a cada 6 horas", async () => {
    const { ctrl, fake } = setup();
    fake.onCheck = async (u) => {
      u.emit("update-not-available", { version: "1.0.0" });
      return {};
    };
    ctrl.start();
    await vi.advanceTimersByTimeAsync(STARTUP_DELAY_MS);
    expect(ctrl.state().status).toBe("up-to-date");
    expect(fake.checks).toBe(1);
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS - 1);
    expect(fake.checks).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fake.checks).toBe(2);
  });

  it("com a procura automática desligada, só procura quando a pessoa pede", async () => {
    writeFileSync(join(dir, "updater.json"), JSON.stringify({ autoCheck: false }));
    const { ctrl, fake } = setup();
    fake.onCheck = async (u) => {
      u.emit("update-not-available", {});
      return {};
    };
    expect(ctrl.state().prefs).toEqual({ autoCheck: false, beta: false });
    ctrl.start();
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS * 3);
    expect(fake.checks).toBe(0);
    await ctrl.check();
    expect(fake.checks).toBe(1);
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS * 3);
    expect(fake.checks).toBe(1);

    // Ligar de novo agenda a próxima procura; desligar cancela.
    ctrl.setPrefs({ autoCheck: true });
    await vi.advanceTimersByTimeAsync(STARTUP_DELAY_MS);
    expect(fake.checks).toBe(2);
    ctrl.setPrefs({ autoCheck: false });
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS * 3);
    expect(fake.checks).toBe(2);
    expect(JSON.parse(readFileSync(join(dir, "updater.json"), "utf8"))).toEqual({ autoCheck: false, beta: false });
  });

  it("preferências corrompidas voltam ao padrão (procura automática ligada, sem beta)", () => {
    writeFileSync(join(dir, "updater.json"), "{nope");
    expect(setup().ctrl.state().prefs).toEqual({ autoCheck: true, beta: false });
  });
});

describe("updater: versões beta", () => {
  it("versão estável só segue betas se a pessoa pedir", () => {
    const { ctrl, fake } = setup();
    ctrl.start();
    expect(fake.allowPrerelease).toBe(false);
    ctrl.setPrefs({ beta: true });
    expect(fake.allowPrerelease).toBe(true);
    expect(ctrl.state().prefs.beta).toBe(true);
    ctrl.setPrefs({ beta: false });
    expect(fake.allowPrerelease).toBe(false);
  });

  it("versão beta continua seguindo betas mesmo com a opção desligada", () => {
    const { ctrl, fake } = setup({ currentVersion: "1.1.0-beta.2" });
    ctrl.start();
    expect(fake.allowPrerelease).toBe(true);
    ctrl.setPrefs({ beta: false });
    expect(fake.allowPrerelease).toBe(true);
  });
});

describe("updater: instalações que não se atualizam sozinhas", () => {
  it("Linux sem AppImage (.deb/.tar.gz): só avisa e abre a página da versão no GitHub", async () => {
    const { ctrl, fake, created, deps } = setup({ platform: "linux", env: {} });
    fake.onCheck = availableAndDownloaded("1.2.0");
    ctrl.start();
    expect(created).toEqual(["manual"]);
    expect(fake.autoDownload).toBe(false);
    expect(fake.autoInstallOnAppQuit).toBe(false);
    await ctrl.check();
    expect(ctrl.state()).toMatchObject({
      status: "manual",
      version: "1.2.0",
      manualReason: "linux-package",
      releaseUrl: "https://github.com/adryansf/tavern/releases/tag/v1.2.0",
    });
    expect(fake.quitAndInstall).not.toHaveBeenCalled();
    expect(ctrl.installNow()).toBe(true); // vira "baixar"
    expect(deps.openExternal).toHaveBeenCalledWith("https://github.com/adryansf/tavern/releases/tag/v1.2.0");
    expect(fake.quitAndInstall).not.toHaveBeenCalled();
  });

  it("AppImage atualiza sozinho", () => {
    const { ctrl, created } = setup({ platform: "linux", env: { APPIMAGE: "/opt/Tavern.AppImage" } });
    ctrl.start();
    expect(created).toEqual(["auto"]);
    expect(ctrl.state().manualReason).toBeNull();
  });

  it("macOS sem assinatura no build: já começa só avisando, sem baixar nada", async () => {
    const { ctrl, fake, created } = setup({ platform: "darwin", macSigned: false });
    fake.onCheck = availableAndDownloaded("1.3.0");
    expect(detectManualReason("darwin", {}, false)).toBe("mac-unsigned");
    expect(detectManualReason("darwin", {}, true)).toBeNull();
    expect(detectManualReason("win32", {}, false)).toBeNull(); // a definição só vale para o macOS
    ctrl.start();
    expect(created).toEqual(["manual"]);
    expect(fake.autoDownload).toBe(false);
    expect(fake.autoInstallOnAppQuit).toBe(false);
    await ctrl.check();
    expect(ctrl.state()).toMatchObject({ status: "manual", version: "1.3.0", manualReason: "mac-unsigned" });
    expect(fake.quitAndInstall).not.toHaveBeenCalled();
  });

  it("recusa do Squirrel fica salva para esta versão: na próxima abertura nem baixa; numa versão nova tenta de novo", async () => {
    const first = setup({ platform: "darwin" });
    first.fake.onCheck = async (u) => {
      u.emit("update-available", { version: "1.3.0" });
      u.emit("update-downloaded", { version: "1.3.0" }); // o MacUpdater avisa antes do Squirrel validar
      u.emit("error", new Error("Code signature at URL file:///Applications/Tavern.app did not pass validation"));
      return {};
    };
    first.ctrl.setPrefs({ beta: true });
    first.ctrl.start();
    await first.ctrl.check();
    expect(first.ctrl.state()).toMatchObject({ status: "manual", manualReason: "mac-unsigned" });
    expect(JSON.parse(readFileSync(join(dir, "updater.json"), "utf8"))).toEqual({ autoCheck: true, beta: true, macUnsignedVersion: "1.0.0" });

    // Mesma versão do app: começa em modo manual, sem baixar.
    const again = setup({ platform: "darwin" });
    expect(again.ctrl.state()).toMatchObject({ manualReason: "mac-unsigned", prefs: { autoCheck: true, beta: true } });
    again.ctrl.start();
    expect(again.created).toEqual(["manual"]);
    expect(again.fake.autoDownload).toBe(false);
    // Mudar preferências não apaga a recusa salva.
    again.ctrl.setPrefs({ beta: false });
    expect(JSON.parse(readFileSync(join(dir, "updater.json"), "utf8"))).toEqual({ autoCheck: true, beta: false, macUnsignedVersion: "1.0.0" });

    // App já atualizado à mão para outra versão: volta a tentar a atualização automática.
    const newer = setup({ platform: "darwin", currentVersion: "1.3.0" });
    expect(newer.ctrl.state().manualReason).toBeNull();
    // E a recusa salva não vale em outro sistema.
    expect(setup({ platform: "win32" }).ctrl.state().manualReason).toBeNull();
  });

  it("macOS sem assinatura: o erro do Squirrel vira 'baixar versão X' em vez de erro", async () => {
    const { ctrl, fake, deps } = setup({ platform: "darwin" });
    fake.onCheck = async (u) => {
      u.emit("update-available", { version: "1.3.0" });
      u.emit("error", new Error("Code signature at URL file:///Applications/Tavern.app did not pass validation"));
      return {};
    };
    ctrl.start();
    await ctrl.check();
    expect(ctrl.state()).toMatchObject({ status: "manual", version: "1.3.0", manualReason: "mac-unsigned", error: null });
    expect(fake.autoDownload).toBe(false);
    expect(fake.autoInstallOnAppQuit).toBe(false);
    expect(ctrl.openDownload()).toBe(true);
    expect(deps.openExternal).toHaveBeenCalledWith("https://github.com/adryansf/tavern/releases/tag/v1.3.0");
  });

  it("não abre endereços estranhos mesmo se a versão vier esquisita", async () => {
    const { ctrl, fake, deps } = setup({ platform: "linux" });
    fake.onCheck = async (u) => {
      u.emit("update-available", { version: "1.0.0/../../../evil" });
      return {};
    };
    ctrl.start();
    await ctrl.check();
    expect(ctrl.state().releaseUrl).toBe("https://github.com/adryansf/tavern/releases/latest");
    ctrl.openDownload();
    expect(deps.openExternal).toHaveBeenCalledWith("https://github.com/adryansf/tavern/releases/latest");
  });
});

describe("updater: falhas", () => {
  it("erro aparece no estado, não derruba nada e as novas tentativas esperam cada vez mais", async () => {
    const { ctrl, fake } = setup();
    fake.onCheck = async (u) => {
      const err = new Error("net::ERR_INTERNET_DISCONNECTED\n    at stack line");
      u.emit("error", err);
      throw err;
    };
    ctrl.start();
    await vi.advanceTimersByTimeAsync(STARTUP_DELAY_MS);
    expect(fake.checks).toBe(1);
    expect(ctrl.state()).toMatchObject({ status: "error", error: "net::ERR_INTERNET_DISCONNECTED" });

    await vi.advanceTimersByTimeAsync(RETRY_BASE_MS - 1);
    expect(fake.checks).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fake.checks).toBe(2);
    await vi.advanceTimersByTimeAsync(RETRY_BASE_MS * 2);
    expect(fake.checks).toBe(3);
    await vi.advanceTimersByTimeAsync(RETRY_BASE_MS * 4);
    expect(fake.checks).toBe(4);

    // Voltou a rede: o próximo sucesso zera a espera.
    fake.onCheck = async (u) => {
      u.emit("update-not-available", {});
      return {};
    };
    await ctrl.check();
    expect(ctrl.state()).toMatchObject({ status: "up-to-date", error: null });
    const before = fake.checks;
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS);
    expect(fake.checks).toBe(before + 1);
  });

  it("download automático que falha não deixa promessa sem tratamento e vira erro", async () => {
    vi.useRealTimers(); // precisa de setImmediate de verdade para o Node acusar promessas sem tratamento
    const { ctrl, fake } = setup();
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      fake.onCheck = async (u) => {
        u.emit("update-available", { version: "1.1.0" });
        // Igual ao electron-updater: emite "error" e rejeita a promessa do download.
        const downloadPromise = Promise.resolve().then(() => {
          const err = new Error("sha512 checksum mismatch");
          u.emit("error", err);
          throw err;
        });
        return { updateInfo: { version: "1.1.0" }, downloadPromise };
      };
      ctrl.start();
      await ctrl.check();
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      expect(ctrl.state()).toMatchObject({ status: "error", error: "sha512 checksum mismatch" });

      // Rejeição sem evento (ex.: download cancelado) também sai de "baixando".
      fake.onCheck = async (u) => {
        u.emit("update-available", { version: "1.1.0" });
        return { downloadPromise: Promise.reject(new Error("cancelled")) };
      };
      await ctrl.check();
      await new Promise((r) => setImmediate(r));
      expect(ctrl.state()).toMatchObject({ status: "error", error: "cancelled" });
      await new Promise((r) => setImmediate(r));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      ctrl.stop();
      process.off("unhandledRejection", unhandled);
    }
  });

  it("procura que falha sem emitir evento também vira erro (e não estoura)", async () => {
    const { ctrl, fake } = setup();
    fake.onCheck = async () => {
      throw new Error("boom");
    };
    ctrl.start();
    await expect(ctrl.check()).resolves.toMatchObject({ status: "error", error: "boom" });
  });

  it("falha ao criar o atualizador vira erro, sem exceção", () => {
    const { ctrl } = setup({
      createUpdater: () => {
        throw new Error("app-update.yml missing");
      },
    });
    expect(() => ctrl.start()).not.toThrow();
    expect(ctrl.state()).toMatchObject({ status: "error", error: "app-update.yml missing" });
  });

  it("quitAndInstall que falha vira erro no estado", async () => {
    const { ctrl, fake } = setup();
    fake.onCheck = availableAndDownloaded("1.1.0");
    fake.quitAndInstall.mockImplementation(() => {
      throw new Error("installer missing");
    });
    ctrl.start();
    await ctrl.check();
    expect(ctrl.installNow()).toBe(false);
    expect(ctrl.state()).toMatchObject({ status: "error", error: "installer missing" });
  });

  it("um ouvinte do estado que falha não quebra o atualizador", async () => {
    const { ctrl, fake } = setup({
      onState: () => {
        throw new Error("window gone");
      },
    });
    fake.onCheck = async (u) => {
      u.emit("update-not-available", {});
      return {};
    };
    ctrl.start();
    await expect(ctrl.check()).resolves.toMatchObject({ status: "up-to-date" });
  });
});

describe("updater: canais IPC", () => {
  it("expõe só as ações previstas e valida o que vem da interface", async () => {
    const { ctrl, fake } = setup();
    fake.onCheck = async (u) => {
      u.emit("update-not-available", {});
      return {};
    };
    ctrl.start();
    const h = updaterIpcHandlers(ctrl);
    expect(Object.keys(h).sort()).toEqual(["updater:check", "updater:download", "updater:get", "updater:install", "updater:prefs"]);
    expect(h["updater:get"]!()).toMatchObject({ status: "idle", currentVersion: "1.0.0" });
    await expect(h["updater:check"]!()).resolves.toMatchObject({ status: "up-to-date" });
    expect(h["updater:install"]!()).toBe(false);

    expect(h["updater:prefs"]!({ beta: true, autoCheck: "no", __proto__: { evil: true } })).toMatchObject({ prefs: { autoCheck: true, beta: true } });
    expect(h["updater:prefs"]!("garbage")).toMatchObject({ prefs: { autoCheck: true, beta: true } });
    expect(JSON.parse(readFileSync(join(dir, "updater.json"), "utf8"))).toEqual({ autoCheck: true, beta: true });
  });
});
