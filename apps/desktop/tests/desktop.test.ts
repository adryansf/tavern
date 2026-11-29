import { EventEmitter } from "node:events";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";

// Telemetria (privacy-telemetry.ts): os SDKs importam o Electron de verdade por conta própria, fora do alcance do
// mock de "electron" de cada teste. Aqui eles nunca enviam nada; ficam simulados no arquivo inteiro.
vi.mock("@sentry/electron/main", () => ({
  init: vi.fn(),
  captureException: vi.fn(),
  setUser: vi.fn(),
  getClient: vi.fn(() => undefined),
  getCurrentScope: vi.fn(() => ({ setUser: vi.fn(), clear: vi.fn() })),
}));
vi.mock("@sentry/electron/preload-namespaced", () => ({ hookupIpc: vi.fn() }));
vi.mock("posthog-node", () => ({
  PostHog: class {
    capture = vi.fn();
    enable = vi.fn();
    disable = vi.fn();
    shutdown = vi.fn(async () => {});
    flush = vi.fn(async () => {});
  },
}));

function createElectronMock(opts: {
  userData: string;
  uiDir: string;
  encryptionAvailable?: boolean;
  linuxBackend?: string;
  loadUrlImpl?: (url: string) => Promise<void>;
}) {
  const appEmitter = new EventEmitter();
  const ipcMain = Object.assign(new EventEmitter(), { handle: vi.fn() });
  const protocolHandlers = new Map<string, (req: Request) => Promise<Response>>();
  const createdWindows: any[] = [];
  const createdViews: any[] = [];
  const forkedCores: any[] = [];
  const sessions = new Map<string, any>();
  let wcSeq = 100;

  const makeWebContents = (getUrl: () => string, loadFn: (url: string) => Promise<void>) => {
    const wcEmitter = new EventEmitter();
    const id = wcSeq++;
    let destroyed = false;
    const wc: any = Object.assign(wcEmitter, {
      id,
      mainFrame: { id },
      getURL: getUrl,
      send: vi.fn(),
      postMessage: vi.fn(),
      setAudioMuted: vi.fn(),
      setZoomFactor: vi.fn(),
      reload: vi.fn(),
      isDestroyed: () => destroyed,
      close: vi.fn(() => {
        if (destroyed) return;
        destroyed = true;
        wc.emit("destroyed");
      }),
      loadURL: loadFn,
      setWindowOpenHandler: vi.fn((fn: any) => {
        wc._windowOpenHandler = fn;
      }),
      executeJavaScript: vi.fn(async () => true),
      debugger: {
        attach: vi.fn(),
        sendCommand: vi.fn(async () => ({})),
      },
    });
    return wc;
  };

  class MockBrowserWindow extends EventEmitter {
    webContents: any;
    contentView: { children: any[]; addChildView: any; removeChildView: any };
    destroyed = false;
    opts: any;
    currentUrl = "";
    loadURL = vi.fn(async (url: string) => {
      this.currentUrl = url;
      if (opts.loadUrlImpl) await opts.loadUrlImpl(url);
    });
    show = vi.fn();
    focus = vi.fn();
    hide = vi.fn(() => {
      if (this.destroyed) throw new Error("Object has been destroyed");
    });
    getContentSize = vi.fn(() => [1200, 780]);
    isDestroyed = () => this.destroyed;
    close = vi.fn(() => {
      if (this.destroyed) return;
      this.emit("close");
      this.destroy();
    });
    destroy = vi.fn(() => {
      if (this.destroyed) return;
      this.destroyed = true;
      this.emit("closed");
    });
    constructor(windowOpts: any) {
      super();
      this.opts = windowOpts;
      this.webContents = makeWebContents(() => this.currentUrl, this.loadURL);
      const children: any[] = [];
      this.contentView = {
        children,
        addChildView: vi.fn((v: any) => {
          if (!children.includes(v)) children.push(v);
        }),
        removeChildView: vi.fn((v: any) => {
          const idx = children.indexOf(v);
          if (idx >= 0) children.splice(idx, 1);
        }),
      };
      createdWindows.push(this);
    }
  }

  class MockWebContentsView {
    webContents: any;
    opts: any;
    currentUrl = "";
    visible = false;
    bounds = { x: 0, y: 0, width: 0, height: 0 };
    borderRadius = 0;
    backgroundColor = "";
    setBackgroundColor = vi.fn((c: string) => { this.backgroundColor = c; });
    setBorderRadius = vi.fn((r: number) => { this.borderRadius = r; });
    setVisible = vi.fn((v: boolean) => { this.visible = v; });
    setBounds = vi.fn((b: any) => { this.bounds = b; });
    constructor(viewOpts: any = {}) {
      this.opts = viewOpts;
      this.webContents = makeWebContents(
        () => this.currentUrl,
        vi.fn(async (url: string) => {
          this.currentUrl = url;
          if (opts.loadUrlImpl) await opts.loadUrlImpl(url);
        }),
      );
      createdViews.push(this);
    }
  }

  class MockTray extends EventEmitter {
    setToolTip = vi.fn();
    setContextMenu = vi.fn();
  }

  class MockMessageChannelMain {
    port1 = new EventEmitter();
    port2 = new EventEmitter();
  }

  const electron = {
    BrowserWindow: MockBrowserWindow,
    WebContentsView: MockWebContentsView,
    Tray: MockTray,
    Menu: { setApplicationMenu: vi.fn(), buildFromTemplate: vi.fn(() => ({})) },
    MessageChannelMain: MockMessageChannelMain,
    nativeImage: { createFromPath: vi.fn(() => ({ isEmpty: () => true })), createEmpty: vi.fn(() => ({})) },
    shell: { openExternal: vi.fn() },
    autoUpdater: new EventEmitter(), // autoUpdater nativo (só o evento before-quit-for-update é usado)
    ipcMain,
    protocol: {
      registerSchemesAsPrivileged: vi.fn(),
      handle: vi.fn((scheme: string, handler: (req: Request) => Promise<Response>) => {
        protocolHandlers.set(scheme, handler);
      }),
    },
    net: {
      fetch: vi.fn(async (fileUrl: string) => {
        const p = new URL(fileUrl).pathname;
        return new Response(readFileSync(p), { status: 200 });
      }),
    },
    safeStorage: {
      isEncryptionAvailable: vi.fn(() => opts.encryptionAvailable ?? true),
      getSelectedStorageBackend: vi.fn(() => opts.linuxBackend ?? "gnome_libsecret"),
      encryptString: vi.fn((s: string) => Buffer.from("ENC:" + s, "utf8")),
      decryptString: vi.fn((b: Buffer) => b.toString("utf8").replace(/^ENC:/, "")),
    },
    session: {
      defaultSession: { webRequest: { onHeadersReceived: vi.fn() }, setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() },
      fromPartition: vi.fn((partition: string) => {
        if (!sessions.has(partition)) {
          sessions.set(partition, { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() });
        }
        return sessions.get(partition)!;
      }),
    },
    utilityProcess: {
      fork: vi.fn(() => {
        const proc = Object.assign(new EventEmitter(), { postMessage: vi.fn() });
        forkedCores.push(proc);
        return proc;
      }),
    },
    app: Object.assign(appEmitter, {
      getPath: vi.fn(() => opts.userData),
      getVersion: vi.fn(() => "0.1.0"),
      getAppMetrics: vi.fn(() => []),
      requestSingleInstanceLock: vi.fn(() => true),
      setAboutPanelOptions: vi.fn(),
      getLocale: vi.fn(() => "pt-BR"),
      setAppUserModelId: vi.fn(),
      whenReady: vi.fn(() => Promise.resolve()),
      quit: vi.fn(),
    }),
  };

  return { electron, protocolHandlers, createdWindows, createdViews, forkedCores, sessions, ipcMain, appEmitter };
}

const dirs: string[] = [];
afterEach(() => {
  vi.resetModules();
  vi.doUnmock("electron");
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("desktop security — BrowserHost", () => {
  it("scopes hookScript to top-level expected origin, escapes literals, and matches WS by hostname", async () => {
    const dir = mkdtempSync(join(tmpdir(), "idle-desk-"));
    dirs.push(dir);
    const mock = createElectronMock({ userData: dir, uiDir: join(dir, "ui") });
    vi.doMock("electron", () => mock.electron);
    const { hookScript } = await import("../src/browser-host.ts");

    const script = hookScript({
      profileId: "pokeidle:acc1",
      url: "https://pokeidle.io/app",
      wsMatch: "pokeidle.io",
      localStorage: { sessao: '{"token":"tok\u2028</script>"}' },
    });
    expect(script).not.toContain("\u2028");
    expect(script).not.toContain("</script>");

    // Helper to execute hookScript in a synthetic browser window context
    const runInWindow = (origin: string, isTop: boolean) => {
      const storage = new Map<string, string>();
      const sessionStore = new Map<string, string>();
      const events: any[] = [];
      class FakeWS {
        url: string;
        readyState = 1;
        listeners = new Map<string, Function[]>();
        constructor(url: string) {
          this.url = url;
        }
        addEventListener(ev: string, fn: Function) {
          (this.listeners.get(ev) ?? (this.listeners.set(ev, []), this.listeners.get(ev)!)).push(fn);
        }
        send(_d: string) {}
      }
      const win: any = {
        URL,
        location: { origin, href: origin + "/app" },
        localStorage: { setItem: (k: string, v: string) => storage.set(k, v) },
        sessionStorage: {
          getItem: (k: string) => sessionStore.get(k) ?? null,
          setItem: (k: string, v: string) => sessionStore.set(k, v),
        },
        WebSocket: FakeWS,
        __tavernBridge: {
          open: () => events.push(["open"]),
          frameIn: (d: string) => events.push(["in", d]),
          frameOut: (d: string) => events.push(["out", d]),
          close: (c: number, r: string) => events.push(["close", c, r]),
        },
      };
      win.window = win;
      win.top = isTop ? win : {};
      vm.runInNewContext(script, win);
      return { win, storage, events };
    };

    // 1. Third-party iframe MUST NOT receive token or WS hook
    const iframe = runInWindow("https://pokeidle.io", false);
    expect(iframe.storage.size).toBe(0);
    expect(iframe.win.__tavernSend).toBeUndefined();

    // 2. Cross-origin navigation (e.g. OAuth) MUST NOT receive token
    const oauth = runInWindow("https://accounts.google.com", true);
    expect(oauth.storage.size).toBe(0);
    expect(oauth.win.__tavernSend).toBeUndefined();

    // 3. Expected top-level origin gets token and hostname-scoped WS hook
    const game = runInWindow("https://pokeidle.io", true);
    expect(game.storage.get("sessao")).toBe('{"token":"tok\u2028</script>"}');
    const spoofed = new game.win.WebSocket("wss://evil.example/?ref=pokeidle.io");
    spoofed.listeners.get("open")?.forEach((f: Function) => f());
    expect(game.events).toEqual([]);
    const real = new game.win.WebSocket("wss://ws.pokeidle.io/live");
    real.listeners.get("open")?.forEach((f: Function) => f());
    expect(game.events).toEqual([["open"]]);
  });

  it("enforces URL scheme, cleans up failed open(), filters IPC events, and scopes readLocalStorage", async () => {
    const dir = mkdtempSync(join(tmpdir(), "idle-bh-"));
    dirs.push(dir);
    let failLoad = false;
    const mock = createElectronMock({
      userData: dir,
      uiDir: join(dir, "ui"),
      loadUrlImpl: async () => {
        if (failLoad) throw new Error("ERR_CONNECTION_FAILED");
      },
    });
    vi.doMock("electron", () => mock.electron);
    const { BrowserHost } = await import("../src/browser-host.ts");
    const emitted: any[] = [];
    const host = new BrowserHost((sid, ev, args) => emitted.push([sid, ev, args]));

    // Disallowed schemes rejected
    await expect(host.open("s0", { profileId: "p", url: "file:///etc/passwd", wsMatch: "pokeidle.io" })).rejects.toThrow(/scheme/);
    await expect(host.open("s0", { profileId: "p", url: "app://ui/", wsMatch: "pokeidle.io" })).rejects.toThrow(/scheme/);

    // Failed loadURL closes WebContentsView and cleans up all tracking maps
    failLoad = true;
    await expect(
      host.open("s1", { profileId: "pokeidle:acc1", url: "https://pokeidle.io/app", wsMatch: "pokeidle.io" }),
    ).rejects.toThrow("ERR_CONNECTION_FAILED");
    expect(host.entries.size).toBe(0);
    expect(host.bySender.size).toBe(0);
    expect(mock.createdViews.at(-1).webContents.isDestroyed()).toBe(true);

    // Login profiles use in-memory partition (no persist:) and open a standalone BrowserWindow
    failLoad = false;
    await host.open("s2", { profileId: "pokeidle:login-abc", url: "https://pokeidle.io/app", wsMatch: "pokeidle.io" });
    expect(mock.electron.session.fromPartition).toHaveBeenCalledWith("pokeidle:login-abc");

    const win = mock.createdWindows.at(-1);
    expect(win.loadURL.mock.calls.map((c: unknown[]) => c[0])).toEqual(["data:text/html,<!doctype html>", "https://pokeidle.io/app"]);
    expect(win.loadURL.mock.invocationCallOrder[0]).toBeLessThan(win.webContents.debugger.attach.mock.invocationCallOrder[0]);
    // gw:ev blocks "closed" and subframe events
    mock.ipcMain.emit("gw:ev", { sender: win.webContents, senderFrame: win.webContents.mainFrame }, "closed");
    mock.ipcMain.emit("gw:ev", { sender: win.webContents, senderFrame: { id: 999 } }, "in", "bad");
    mock.ipcMain.emit("gw:ev", { sender: win.webContents, senderFrame: win.webContents.mainFrame }, "in", "good");
    expect(emitted).toEqual([["s2", "in", ["good"]]]);

    // readLocalStorage refuses cross-origin pages
    win.currentUrl = "https://accounts.google.com/signin";
    expect(await host.readLocalStorage("s2", "sessao")).toBeNull();
    win.currentUrl = "https://pokeidle.io/app";
    win.webContents.executeJavaScript.mockResolvedValueOnce('{"nick":"Ash"}');
    expect(await host.readLocalStorage("s2", "sessao")).toBe('{"nick":"Ash"}');

    // The bridge only talks to the game page: IPC and outgoing frames are dropped on any other origin
    emitted.length = 0;
    win.currentUrl = "https://evil.example/";
    mock.ipcMain.emit("gw:ev", { sender: win.webContents, senderFrame: win.webContents.mainFrame }, "in", "forged");
    expect(emitted).toEqual([]);
    win.webContents.executeJavaScript.mockClear();
    await expect(host.send("s2", '{"t":"x"}')).rejects.toThrow(/not open/);
    host.setBanner("s2", "hi", "active");
    expect(win.webContents.executeJavaScript).not.toHaveBeenCalled();
    win.currentUrl = "https://pokeidle.io/app";
    await host.send("s2", '{"t":"x"}');
    expect(win.webContents.executeJavaScript).toHaveBeenCalledWith('window.__tavernSend("{\\"t\\":\\"x\\"}")', true);

    // Game sessions deny camera/microphone/geolocation; harmless permissions stay allowed
    const ses = mock.sessions.get("pokeidle:login-abc");
    const decide = ses.setPermissionRequestHandler.mock.calls[0][0];
    const answers: Record<string, boolean> = {};
    for (const p of ["media", "geolocation", "fullscreen", "notifications"]) decide(null, p, (ok: boolean) => (answers[p] = ok));
    expect(answers).toEqual({ media: false, geolocation: false, fullscreen: true, notifications: true });
    expect(ses.setPermissionCheckHandler.mock.calls[0][0](null, "media")).toBe(false);

    // setBanner and hide do not throw after close
    await host.close("s2");
    expect(() => host.setBanner("s2", "hi", "active")).not.toThrow();
    expect(() => host.hide("s2")).not.toThrow();
  });

  it("embeds account views in mainWindow, syncs bounds, toggles mute/zoom, and detaches/re-docks safely", async () => {
    const dir = mkdtempSync(join(tmpdir(), "idle-deck-"));
    dirs.push(dir);
    const mock = createElectronMock({ userData: dir, uiDir: join(dir, "ui") });
    vi.doMock("electron", () => mock.electron);
    const { BrowserHost } = await import("../src/browser-host.ts");
    const mainWin = new mock.electron.BrowserWindow({});
    const deckChanges: any[] = [];
    const focused: string[] = [];
    const host = new BrowserHost(() => {}, {
      getMainWindow: () => mainWin as any,
      onDeckChange: (views) => deckChanges.push(views),
      onFocusAccount: (id) => focused.push(id),
    });

    await host.open("s1", { profileId: "pokeidle:acc1", url: "https://pokeidle.io/app", title: "Ash", wsMatch: "pokeidle.io" });
    const view = mock.createdViews.at(-1);
    expect(view.webContents.loadURL.mock.calls.map((c: unknown[]) => c[0])).toEqual(["data:text/html,<!doctype html>", "https://pokeidle.io/app"]);
    expect(view.webContents.loadURL.mock.invocationCallOrder[0]).toBeLessThan(view.webContents.debugger.attach.mock.invocationCallOrder[0]);
    expect(view.opts.webPreferences.backgroundThrottling).toBe(false);
    expect(mainWin.contentView.children).toContain(view);
    expect(view.visible).toBe(false);

    host.syncDeck([{ accountId: "acc1", x: 10.4, y: 20.6, width: 400, height: 300 }]);
    expect(view.bounds).toEqual({ x: 10, y: 21, width: 400, height: 300 });
    expect(view.visible).toBe(true);

    host.setMuted("acc1", false);
    expect(view.webContents.setAudioMuted).toHaveBeenCalledWith(false);
    host.setZoom("acc1", 2.5);
    expect(view.webContents.setZoomFactor).toHaveBeenCalledWith(1.5);
    host.show("s1");
    expect(focused).toEqual(["acc1"]);

    // Detach moves view to a popout BrowserWindow, and closing the popout re-docks without destroying webContents
    host.detachAccount("acc1");
    expect(mainWin.contentView.children).not.toContain(view);
    const popout = mock.createdWindows.at(-1);
    expect(popout.contentView.children).toContain(view);
    expect(host.listDeckViews()[0]).toMatchObject({ accountId: "acc1", detached: true, muted: false, zoom: 1.5 });

    popout.close();
    expect(view.webContents.isDestroyed()).toBe(false);
    expect(mainWin.contentView.children).toContain(view);
    expect(view.bounds).toEqual({ x: 10, y: 21, width: 400, height: 300 });
    expect(host.listDeckViews()[0].detached).toBe(false);
    expect(deckChanges.length).toBeGreaterThan(0);

    await host.close("s1");
    expect(view.webContents.isDestroyed()).toBe(true);
    expect(host.listDeckViews()).toEqual([]);

    // Opening a new session for the same account closes any stale view without leaving duplicates
    await host.open("s2a", { profileId: "pokeidle:acc1", url: "https://pokeidle.io/app", title: "Ash", wsMatch: "pokeidle.io" });
    const v1 = mock.createdViews.at(-1);
    await host.open("s2b", { profileId: "pokeidle:acc1", url: "https://pokeidle.io/app", title: "Ash", wsMatch: "pokeidle.io" });
    const v2 = mock.createdViews.at(-1);
    expect(v1.webContents.isDestroyed()).toBe(true);
    expect(v2.webContents.isDestroyed()).toBe(false);
    expect(host.listDeckViews()).toHaveLength(1);
    await host.close("s2b");
  });
});

describe("desktop security — main protocol & safeStorage keeper", () => {
  it("blocks sibling-prefix path traversal, malformed URIs, symlinks, and worker CSP bypasses; enforces keeperAvailable", async () => {
    const dir = mkdtempSync(join(tmpdir(), "idle-main-"));
    dirs.push(dir);
    // Mirror __dirname/ui alongside a sibling dir starting with "ui"
    const srcDir = join(import.meta.dirname, "..", "src");
    const uiDir = join(srcDir, "ui");
    const siblingDir = join(srcDir, "ui-secret-test");
    mkdirSync(uiDir, { recursive: true });
    mkdirSync(siblingDir, { recursive: true });
    writeFileSync(join(uiDir, "index.html"), "<html>ok</html>");
    writeFileSync(join(uiDir, "hunt-worker.js"), "// worker");
    writeFileSync(join(siblingDir, "leak.txt"), "TOP-SECRET");
    const outsideFile = join(dir, "outside.txt");
    writeFileSync(outsideFile, "OUTSIDE");
    symlinkSync(outsideFile, join(uiDir, "escape.txt"));

    const mock = createElectronMock({
      userData: dir,
      uiDir,
      encryptionAvailable: true,
      linuxBackend: "basic_text", // insecure fallback on Linux
    });
    vi.doMock("electron", () => mock.electron);

    try {
      await import("../src/main.ts");
      await new Promise((r) => setTimeout(r, 20));
      const handler = mock.protocolHandlers.get("app")!;
      expect(handler).toBeTypeOf("function");

      // Sibling directory traversal MUST be 403
      const siblingRes = await handler(new Request("app://ui/..%2fui-secret-test%2fleak.txt"));
      expect(siblingRes.status).toBe(403);

      // Symlink escaping UI_DIR MUST be 403
      const symRes = await handler(new Request("app://ui/escape.txt"));
      expect(symRes.status).toBe(403);

      // Malformed percent-encoding and null bytes MUST be 400
      expect((await handler(new Request("app://ui/%E0%A4%A"))).status).toBe(400);
      expect((await handler(new Request("app://ui/index.html%00.png"))).status).toBe(400);

      // Wrong host MUST be 403
      expect((await handler(new Request("app://evil/index.html"))).status).toBe(403);

      // hunt-worker.js variants ALL get WORKER_CSP (sandbox allow-scripts)
      for (const path of ["/hunt-worker.js", "//hunt-worker.js", "/./hunt-worker.js", "/%68unt-worker.js"]) {
        const res = await handler(new Request("app://ui" + path));
        expect(res.status).toBe(200);
        expect(res.headers.get("content-security-policy")).toContain("sandbox allow-scripts");
      }

      // keeper.save MUST refuse when keeperAvailable() is false (Linux basic_text)
      const coreProc = mock.forkedCores[0]!;
      const replies: any[] = [];
      coreProc.postMessage.mockImplementation((m: any) => replies.push(m));
      if (process.platform === "linux") {
        coreProc.emit("message", { t: "rpc", id: 1, method: "keeper.save", args: ["secret-dek"] });
        await vi.waitFor(() => expect(replies.some((r) => r.id === 1)).toBe(true));
        expect(replies.find((r) => r.id === 1)).toMatchObject({ ok: false });
      }

      // When keeperAvailable() is true, keeper.save writes atomically with 0600 even over a 0644 file
      mock.electron.safeStorage.getSelectedStorageBackend.mockReturnValue("gnome_libsecret");
      const keeperFile = join(dir, "keeper.bin");
      writeFileSync(keeperFile, "old", { mode: 0o644 });
      coreProc.emit("message", { t: "rpc", id: 2, method: "keeper.save", args: ["secret-dek"] });
      await vi.waitFor(() => expect(replies.some((r) => r.id === 2)).toBe(true));
      expect(replies.find((r) => r.id === 2)).toMatchObject({ ok: true });
      if (process.platform !== "win32") {
        expect(statSync(keeperFile).mode & 0o777).toBe(0o600);
      }

      // mainWindow will-navigate blocks external origins
      const mainWin = mock.createdWindows[0]!;
      expect(mainWin.opts.webPreferences).toMatchObject({ contextIsolation: true, sandbox: true, nodeIntegration: false });
      const navEv = { preventDefault: vi.fn() };
      mainWin.webContents.emit("will-navigate", navEv, "https://evil.example/");
      expect(navEv.preventDefault).toHaveBeenCalledTimes(1);

      // Window opens: about:blank (chat pop-out) stays in the app; https goes to the system browser
      const open = mainWin.webContents._windowOpenHandler;
      expect(open({ url: "about:blank" })).toEqual({ action: "allow" });
      expect(open({ url: "https://example.com/" })).toEqual({ action: "deny" });
      expect(mock.electron.shell.openExternal).toHaveBeenCalledWith("https://example.com/");
      expect(open({ url: "file:///etc/passwd" })).toEqual({ action: "deny" });
      expect(mock.electron.shell.openExternal).toHaveBeenCalledTimes(1);

      // The chat pop-out can't open in-app windows or navigate away (links go to the system browser)
      const child = new mock.electron.BrowserWindow({});
      mainWin.webContents.emit("did-create-window", child);
      expect(child.webContents._windowOpenHandler({ url: "https://evil.example/" })).toEqual({ action: "deny" });
      const childNav = { preventDefault: vi.fn() };
      child.webContents.emit("will-navigate", childNav, "https://evil.example/x");
      expect(childNav.preventDefault).toHaveBeenCalledTimes(1);
      expect(mock.electron.shell.openExternal).toHaveBeenCalledWith("https://evil.example/x");

      // Default session (main UI and its child windows) no longer grants camera/microphone silently
      const decide = mock.electron.session.defaultSession.setPermissionRequestHandler.mock.calls[0][0];
      let granted: boolean | undefined;
      decide(null, "media", (ok: boolean) => (granted = ok));
      expect(granted).toBe(false);

      // Core crash: a new core is forked after the backoff and the UI reloads (re-runs the vault check)
      mainWin.webContents.reload.mockClear();
      coreProc.emit("exit", 1);
      await vi.waitFor(() => expect(mock.forkedCores).toHaveLength(2), { timeout: 3000 });
      expect(mainWin.webContents.reload).toHaveBeenCalledTimes(1);
    } finally {
      rmSync(uiDir, { recursive: true, force: true });
      rmSync(siblingDir, { recursive: true, force: true });
      // Prevent lingering quit/restart side effects
      mock.appEmitter.emit("before-quit");
    }
  });
});

describe("desktop security — core-host vault gate & IPC safety", () => {
  it("blocks hub streams while vault is locked, unsubscribes on lock, and handles req/rpc errors safely", async () => {
    const dir = mkdtempSync(join(tmpdir(), "idle-corehost-"));
    dirs.push(dir);
    const parentPort = Object.assign(new EventEmitter(), { postMessage: vi.fn() });
    const origParent = (process as any).parentPort;
    (process as any).parentPort = parentPort;
    vi.stubEnv("TAVERN_DATA_DIR", dir);
    vi.stubEnv("TAVERN_BROWSER_AVAILABLE", "1");
    vi.stubEnv("TAVERN_KEEPER_AVAILABLE", "0");

    try {
      await import("../src/core-host.ts");
      await vi.waitFor(() => expect(parentPort.postMessage).toHaveBeenCalledWith(expect.objectContaining({ t: "ready" })));

      // Attach a MessagePort while vault is uninitialized (locked)
      const port = Object.assign(new EventEmitter(), { postMessage: vi.fn(), start: vi.fn() });
      parentPort.emit("message", { data: { t: "port" }, ports: [port] });
      port.emit("message", { data: { t: "sub", sid: 1, topic: "telemetry" } });
      expect(port.postMessage).not.toHaveBeenCalled();

      // Setup (unlocks vault) -> pending subscription activates automatically!
      const reqReplies: any[] = [];
      parentPort.postMessage.mockImplementation((m: any) => reqReplies.push(m));
      parentPort.emit("message", {
        data: { t: "req", id: 10, req: { method: "POST", path: "/api/auth/setup", body: { password: "senha-forte-123" }, headers: {}, query: {} } },
        ports: [],
      });
      await vi.waitFor(() => expect(reqReplies.some((r) => r.id === 10)).toBe(true));
      expect(reqReplies.find((r) => r.id === 10).status).toBe(200);
      await vi.waitFor(() => expect(port.postMessage).toHaveBeenCalled());

      // Lock vault -> unsubscribes immediately, no further telemetry emitted
      port.postMessage.mockClear();
      parentPort.emit("message", {
        data: { t: "req", id: 11, req: { method: "POST", path: "/api/auth/logout", headers: {}, query: {} } },
        ports: [],
      });
      await vi.waitFor(() => expect(reqReplies.some((r) => r.id === 11)).toBe(true));
      port.emit("message", { data: { t: "sub", sid: 2, topic: "chat" } });
      expect(port.postMessage).not.toHaveBeenCalled();

      port.emit("close");
    } finally {
      (process as any).parentPort = origParent;
      vi.unstubAllEnvs();
    }
  });
});

describe("desktop security — preload & game-preload", () => {
  it("preload closes previous MessagePort on reconnect and validates subscribe args", async () => {
    const ipc = Object.assign(new EventEmitter(), { send: vi.fn(), invoke: vi.fn() });
    const exposed: Record<string, any> = {};
    vi.doMock("electron", () => ({
      ipcRenderer: ipc,
      contextBridge: { exposeInMainWorld: (k: string, v: any) => (exposed[k] = v) },
    }));
    await import("../src/preload.ts");
    const port1 = { postMessage: vi.fn(), start: vi.fn(), close: vi.fn(), onmessage: null as any };
    const port2 = { postMessage: vi.fn(), start: vi.fn(), close: vi.fn(), onmessage: null as any };
    ipc.emit("tavern:port", { ports: [port1] });
    const off = exposed.tavern.subscribe("telemetry", vi.fn());
    ipc.emit("tavern:port", { ports: [port2] });
    expect(port1.close).toHaveBeenCalledTimes(1);
    expect(port2.postMessage).toHaveBeenCalledWith(expect.objectContaining({ t: "sub", topic: "telemetry" }));
    expect(() => exposed.tavern.subscribe(123 as any, vi.fn())).toThrow(TypeError);
    off();
    exposed.tavern.deck.sync([{ accountId: "acc1", x: 0, y: 0, width: 100, height: 100 }]);
    expect(ipc.send).toHaveBeenCalledWith("deck:sync", [{ accountId: "acc1", x: 0, y: 0, width: 100, height: 100 }]);
  });

  it("game-preload filters non-string frames and sanitizes close args", async () => {
    const sent: any[] = [];
    const exposed: Record<string, any> = {};
    vi.doMock("electron", () => ({
      ipcRenderer: { send: (...a: any[]) => sent.push(a) },
      contextBridge: { exposeInMainWorld: (k: string, v: any) => (exposed[k] = v) },
    }));
    const origWindow = (globalThis as any).window;
    (globalThis as any).window = { addEventListener: vi.fn() };
    try {
      await import("../src/game-preload.ts");
      exposed.__tavernBridge.frameIn(123);
      exposed.__tavernBridge.frameOut({ bad: true });
      exposed.__tavernBridge.frameIn("ok");
      exposed.__tavernBridge.close("bad", 999);
      expect(sent).toEqual([
        ["gw:ev", "in", "ok"],
        ["gw:ev", "close", null, ""],
      ]);
    } finally {
      (globalThis as any).window = origWindow;
    }
  });
  it("game-preload pausa a automação em clique, tecla e toque, mas não no scroll do mouse", async () => {
    const sent: any[] = [];
    vi.doMock("electron", () => ({
      ipcRenderer: { send: (...a: any[]) => sent.push(a) },
      contextBridge: { exposeInMainWorld: () => {} },
    }));
    const listeners: Record<string, (e: Event) => void> = {};
    const origWindow = (globalThis as any).window;
    (globalThis as any).window = { addEventListener: (t: string, f: (e: Event) => void) => (listeners[t] = f) };
    try {
      vi.resetModules();
      await import("../src/game-preload.ts");
      expect(Object.keys(listeners).sort()).toEqual(["keydown", "mousedown", "touchstart"]);
      expect(listeners.wheel).toBeUndefined();
      listeners.mousedown!({ isTrusted: true } as Event);
      expect(sent).toEqual([["gw:ev", "input"]]);
    } finally {
      (globalThis as any).window = origWindow;
    }
  });
});

// Keep pathToFileURL used cleanly in test suite
void pathToFileURL;
