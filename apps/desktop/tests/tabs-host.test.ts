import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

function mockElectron() {
  const views: any[] = [];
  const sessions = new Map<string, any>();
  let seq = 1;
  class MockWebContentsView {
    opts: any;
    visible = false;
    bounds: any = null;
    webContents: any;
    setBackgroundColor = vi.fn();
    setBorderRadius = vi.fn();
    setVisible = vi.fn((v: boolean) => (this.visible = v));
    setBounds = vi.fn((b: any) => (this.bounds = b));
    constructor(opts: any) {
      this.opts = opts;
      let url = "";
      let destroyed = false;
      const wc: any = Object.assign(new EventEmitter(), {
        id: seq++,
        session: opts.webPreferences.session,
        loadURL: vi.fn(async (u: string) => void (url = u)),
        getURL: () => url,
        getTitle: () => "Página",
        isLoading: () => false,
        isCurrentlyAudible: () => false,
        navigationHistory: { canGoBack: () => false, canGoForward: () => false, goBack: vi.fn(), goForward: vi.fn() },
        setAudioMuted: vi.fn(),
        setZoomFactor: vi.fn(),
        reload: vi.fn(),
        stop: vi.fn(),
        getOSProcessId: () => 1000 + wc.id,
        isDestroyed: () => destroyed,
        close: vi.fn(() => {
          if (destroyed) return;
          destroyed = true;
          wc.emit("destroyed");
        }),
        setWindowOpenHandler: vi.fn((fn: any) => (wc.openHandler = fn)),
        capturePage: vi.fn(async () => ({
          isEmpty: () => false,
          getSize: () => ({ width: 800, height: 600 }),
          resize: vi.fn(function (this: any) {
            return this;
          }),
          toJPEG: () => Buffer.from("jpg"),
        })),
      });
      this.webContents = wc;
      views.push(this);
    }
  }
  const children: any[] = [];
  const mainWin: any = {
    isDestroyed: () => false,
    contentView: {
      children,
      addChildView: vi.fn((v: any) => !children.includes(v) && children.push(v)),
      removeChildView: vi.fn((v: any) => children.splice(children.indexOf(v), 1)),
    },
  };
  const popouts: any[] = [];
  class MockBrowserWindow extends EventEmitter {
    destroyed = false;
    kids: any[] = [];
    contentView = {
      addChildView: vi.fn((v: any) => this.kids.push(v)),
      removeChildView: vi.fn((v: any) => this.kids.splice(this.kids.indexOf(v), 1)),
    };
    getContentSize = () => [1200, 780];
    isDestroyed = () => this.destroyed;
    destroy = vi.fn(() => {
      this.destroyed = true;
    });
    close = () => {
      this.emit("close");
      this.destroyed = true;
    };
    constructor(public opts: any) {
      super();
      popouts.push(this);
    }
  }
  const electron = {
    BrowserWindow: MockBrowserWindow,
    WebContentsView: MockWebContentsView,
    session: {
      fromPartition: vi.fn((p: string) => {
        if (!sessions.has(p)) {
          sessions.set(p, {
            partition: p,
            setPermissionRequestHandler: vi.fn(),
            setPermissionCheckHandler: vi.fn(),
            getUserAgent: () => "Mozilla/5.0 Tavern/0.1.0 Chrome/146.0.0.0 Electron/45.4.1 Safari/537.36",
            setUserAgent: vi.fn(),
            clearStorageData: vi.fn(async () => {}),
            fetch: vi.fn(async (url: string) =>
              url.endsWith("/jogar") || url.endsWith("/play")
                ? new Response('<html><head><link rel="icon" sizes="16x16" href="/f16.png"><link rel="icon" sizes="192x192" href="/img/f192.png"></head></html>', { headers: { "content-type": "text/html; charset=utf-8" } })
                : new Response(Buffer.from([137, 80, 78, 71]), { headers: { "content-type": "image/png" } }),
            ),
          });
        }
        return sessions.get(p);
      }),
    },
  };
  return { electron, views, sessions, mainWin, popouts };
}

const dirs: string[] = [];
afterEach(() => {
  vi.resetModules();
  vi.doUnmock("electron");
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), "idle-others-"));
  dirs.push(dir);
  const m = mockElectron();
  vi.doMock("electron", () => m.electron);
  const mod = await import("../src/tabs-host.ts");
  const file = join(dir, "game.json");
  const changes: any[] = [];
  const make = (extra: Record<string, unknown> = {}) =>
    new mod.TabsHost({ file, partition: "game-t", getMainWindow: () => m.mainWin, onChange: (t) => changes.push(t), ...extra });
  return { ...m, mod, file, make, changes, dir };
}

describe("TabsHost — páginas sem automação", () => {
  it("normaliza URLs e só aceita http(s)", async () => {
    const { mod } = await setup();
    expect(mod.normalizeUrl("exemplo.com")).toBe("https://exemplo.com/");
    expect(mod.normalizeUrl(" http://jogo.io/play ")).toBe("http://jogo.io/play");
    expect(mod.normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(mod.normalizeUrl("file:///etc/passwd")).toBeNull();
    expect(mod.normalizeUrl("")).toBeNull();
    expect(mod.normalizeUrl(42)).toBeNull();
  });

  it("cria cada aba numa sessão própria, sem preload nem script injetado, e persiste a lista", async () => {
    const { make, views, sessions, file, mainWin } = await setup();
    const host = make();
    const a = host.create("jogo.io", "Conta 1");
    const b = host.create("https://jogo.io/", "Conta 2");
    expect(views).toHaveLength(2);
    const [va, vb] = views;
    expect(va.opts.webPreferences.session).not.toBe(vb.opts.webPreferences.session);
    expect(va.opts.webPreferences.session.partition).toBe(`persist:game-t:${a.id}`);
    for (const v of views) {
      expect(v.opts.webPreferences.preload).toBeUndefined();
      expect(v.opts.webPreferences.sandbox).toBe(true);
      expect(v.opts.webPreferences.contextIsolation).toBe(true);
      expect(v.webContents.debugger).toBeUndefined();
      expect(v.webContents.loadURL).toHaveBeenCalledWith("https://jogo.io/");
    }
    // Permissões sensíveis negadas em cada sessão. O user agent NÃO é trocado: disfarçar de Chrome faz o
    // Cloudflare Turnstile reprovar (veja prepareSession em tabs-host.ts).
    const ses = sessions.get(`persist:game-t:${a.id}`);
    const decide = ses.setPermissionRequestHandler.mock.calls[0][0];
    const answers: boolean[] = [];
    decide(null, "media", (ok: boolean) => answers.push(ok));
    decide(null, "fullscreen", (ok: boolean) => answers.push(ok));
    expect(answers).toEqual([false, true]);
    expect(ses.setUserAgent).not.toHaveBeenCalled();
    expect(mainWin.contentView.children).toEqual([va, vb]);

    const saved = JSON.parse(readFileSync(file, "utf8"));
    expect(saved.tabs.map((t: any) => [t.id, t.name, t.url])).toEqual([
      [a.id, "Conta 1", "https://jogo.io/"],
      [b.id, "Conta 2", "https://jogo.io/"],
    ]);

    // Reabrir o app recria as mesmas abas (mesmas partições = mesmo login).
    const again = make();
    again.load();
    again.start();
    expect(again.list().map((t) => t.id)).toEqual([a.id, b.id]);
    expect(views.at(-1).opts.webPreferences.session.partition).toBe(`persist:game-t:${b.id}`);
    host.closeAll();
    again.closeAll();
  });

  it("mostra só a aba ativa no retângulo da UI e esconde as outras", async () => {
    const { make, views } = await setup();
    const host = make();
    const a = host.create("a.io", "");
    const b = host.create("b.io", "");
    const [va, vb] = views;
    host.sync({ id: a.id, x: 10.4, y: 20.6, width: 800, height: 600 });
    expect(va.visible).toBe(true);
    expect(va.bounds).toEqual({ x: 10, y: 21, width: 800, height: 600 });
    expect(vb.visible).toBe(false);
    host.sync({ id: b.id, x: 0, y: 0, width: 500, height: 400 });
    expect(vb.visible).toBe(true);
    await vi.waitFor(() => expect(va.visible).toBe(false));
    host.sync(null);
    await vi.waitFor(() => expect(vb.visible).toBe(false));
    host.closeAll();
  });

  it("antes de esconder a página (menu ou modal por cima), guarda um retrato dela para a UI pôr no lugar", async () => {
    const { make, views, changes } = await setup();
    const host = make();
    const a = host.create("a.io", "");
    const [va] = views;
    host.sync({ id: a.id, x: 0, y: 0, width: 800, height: 600 });
    expect(va.visible).toBe(true);

    host.sync(null);
    // A view nativa só some depois do retrato chegar à UI: o painel nunca fica vazio.
    expect(va.visible).toBe(true);
    await vi.waitFor(() => expect(va.visible).toBe(false));
    expect(va.webContents.capturePage).toHaveBeenCalledTimes(1);
    const shot = `data:image/jpeg;base64,${Buffer.from("jpg").toString("base64")}`;
    expect(host.list()[0]!.previewDataUrl).toBe(shot);
    expect(changes.some((list) => list[0]?.previewDataUrl === shot)).toBe(true);

    // Voltar a mostrar antes de terminar o retrato mantém a página visível.
    host.sync({ id: a.id, x: 0, y: 0, width: 800, height: 600 });
    host.sync(null);
    host.sync({ id: a.id, x: 0, y: 0, width: 800, height: 600 });
    await new Promise((r) => setTimeout(r, 120));
    expect(va.visible).toBe(true);
    host.closeAll();
  });

  it("bloqueia navegação e pop-ups fora de http(s); pop-ups web ficam na sessão da aba", async () => {
    const { make, views } = await setup();
    const host = make();
    host.create("jogo.io", "");
    const wc = views[0].webContents;
    const ev = { preventDefault: vi.fn() };
    wc.emit("will-navigate", ev, "file:///etc/passwd");
    expect(ev.preventDefault).toHaveBeenCalled();
    expect(wc.openHandler({ url: "javascript:alert(1)" })).toEqual({ action: "deny" });
    const allowed = wc.openHandler({ url: "https://accounts.example.com/login" });
    expect(allowed.action).toBe("allow");
    expect(allowed.overrideBrowserWindowOptions.webPreferences.session).toBe(wc.session);
    expect(() => host.navigate(host.list()[0]!.id, "javascript:alert(1)")).toThrow();
    host.closeAll();
  });

  it("marca a página com problema quando o processo cai ou a carga falha; reload limpa", async () => {
    const { make, views, changes } = await setup();
    const host = make();
    host.create("jogo.io", "");
    const wc = views[0].webContents;
    expect(host.list()[0]!.problem).toBeNull();

    wc.emit("render-process-gone", {}, { reason: "crashed" });
    expect(host.list()[0]!.problem).toBe("crashed");
    await new Promise((r) => setTimeout(r, 80));
    expect(changes.length).toBeGreaterThan(0);

    host.reload(host.list()[0]!.id);
    expect(host.list()[0]!.problem).toBeNull();

    host.closeAll();
  });

  it("did-finish-load logo após did-fail-load mantém load-failed; nova navegação bem-sucedida limpa", async () => {
    const { make, views } = await setup();
    const host = make();
    host.create("jogo.io", "");
    const wc = views[0].webContents;
    wc.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false, url: "https://jogo.io/" });
    wc.emit("did-fail-load", {}, -105, "NAME_NOT_RESOLVED", "https://jogo.io/", true);
    wc.emit("did-finish-load");
    expect(host.list()[0]!.problem).toBe("load-failed");

    wc.emit("did-start-navigation", { isMainFrame: false, isSameDocument: false });
    wc.emit("did-start-navigation", { isMainFrame: true, isSameDocument: true });
    wc.emit("did-finish-load");
    expect(host.list()[0]!.problem).toBe("load-failed");

    wc.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false, url: "https://jogo.io/" });
    wc.emit("did-finish-load");
    expect(host.list()[0]!.problem).toBeNull();
    host.closeAll();
  });

  it("crashed limpa quando uma carga posterior termina com sucesso", async () => {
    const { make, views } = await setup();
    const host = make();
    host.create("jogo.io", "");
    const wc = views[0].webContents;
    wc.emit("render-process-gone", {}, { reason: "crashed" });
    wc.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false });
    wc.emit("did-finish-load");
    expect(host.list()[0]!.problem).toBeNull();
    host.closeAll();
  });

  it("did-fail-load cancelado (-3) ou de subframe não é problema", async () => {
    const { make, views } = await setup();
    const host = make();
    host.create("jogo.io", "");
    const wc = views[0].webContents;
    wc.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://jogo.io/", true);
    expect(host.list()[0]!.problem).toBeNull();
    wc.emit("did-fail-load", {}, -105, "NAME_NOT_RESOLVED", "https://x.io/", false);
    expect(host.list()[0]!.problem).toBeNull();
    host.closeAll();
  });

  it("fechar a aba destrói a view e apaga os dados da sessão dela", async () => {
    const { make, views, sessions, file, mainWin } = await setup();
    const host = make();
    const a = host.create("a.io", "");
    const b = host.create("b.io", "");
    await host.remove(a.id);
    expect(views[0].webContents.isDestroyed()).toBe(true);
    expect(mainWin.contentView.children).toEqual([views[1]]);
    expect(sessions.get(`persist:game-t:${a.id}`).clearStorageData).toHaveBeenCalled();
    expect(sessions.get(`persist:game-t:${b.id}`).clearStorageData).not.toHaveBeenCalled();
    expect(JSON.parse(readFileSync(file, "utf8")).tabs.map((t: any) => t.id)).toEqual([b.id]);

    host.rename(b.id, "  Principal  ");
    host.setMuted(b.id, true);
    host.setZoom(b.id, 9);
    expect(host.list()[0]).toMatchObject({ name: "Principal", muted: true, zoom: 3 });
    expect(views[1].webContents.setAudioMuted).toHaveBeenLastCalledWith(true);
    host.closeAll();
  });

  it("jogo pelo endereço: até 4 contas lado a lado, na partição própria, com URL padrão do grupo", async () => {
    const { make, views, file } = await setup();
    const host = make({ partition: "game-x", maxTabs: 4 });
    expect(() => host.create(null, "Conta 1")).toThrow("URL inválida"); // sem URL padrão ainda
    host.setDefaultUrl("jogo.exemplo/jogar");
    const ids = [1, 2, 3, 4].map((n) => host.create(null, `Conta ${n}`, { muted: true, zoom: 0.8 }).id);
    expect(() => host.create(null, "Conta 5")).toThrow("limite de 4");
    expect(views[0].opts.webPreferences.session.partition).toBe(`persist:game-x:${ids[0]}`);
    expect(views[0].webContents.loadURL).toHaveBeenCalledWith("https://jogo.exemplo/jogar");
    expect(host.list()[0]).toMatchObject({ muted: true, zoom: 0.8, detached: false });

    // Grade 2×2: as quatro aparecem ao mesmo tempo, cada uma no seu retângulo.
    host.sync(ids.map((id, i) => ({ id, x: (i % 2) * 500, y: Math.floor(i / 2) * 400, width: 500, height: 400 })));
    expect(views.slice(0, 4).map((v: any) => v.visible)).toEqual([true, true, true, true]);
    expect(views[3].bounds).toEqual({ x: 500, y: 400, width: 500, height: 400 });
    // Foco: só uma.
    host.sync([{ id: ids[1]!, x: 0, y: 0, width: 1000, height: 800 }]);
    await vi.waitFor(() => expect(views.slice(0, 4).map((v: any) => v.visible)).toEqual([false, true, false, false]));

    // Trocar a URL padrão leva junto as contas que usavam a antiga.
    host.setDefaultUrl("https://novo.exemplo/");
    expect(host.list().every((t) => t.homeUrl === "https://novo.exemplo/")).toBe(true);
    expect(JSON.parse(readFileSync(file, "utf8")).defaultUrl).toBe("https://novo.exemplo/");

    host.setAllMuted(false);
    host.setAllZoom(1.2);
    expect(host.list().every((t) => !t.muted && t.zoom === 1.2)).toBe(true);
    host.closeAll();
  });

  it("destaca uma conta numa janela própria e devolve ao painel sem perder a sessão", async () => {
    const { make, views, popouts, mainWin } = await setup();
    const host = make({ partition: "game-x", maxTabs: 4 });
    const a = host.create("jogo.exemplo", "Conta 1");
    const view = views[0];
    host.sync([{ id: a.id, x: 0, y: 0, width: 600, height: 400 }]);

    host.detach(a.id);
    const pop = popouts.at(-1);
    expect(pop.kids).toContain(view);
    expect(mainWin.contentView.children).not.toContain(view);
    expect(host.list()[0]!.detached).toBe(true);
    // O painel não reposiciona uma conta destacada.
    host.sync([{ id: a.id, x: 5, y: 5, width: 300, height: 200 }]);
    expect(view.bounds).toEqual({ x: 0, y: 0, width: 1200, height: 780 });

    // Fechar a janela devolve a conta ao painel, viva.
    pop.close();
    expect(view.webContents.isDestroyed()).toBe(false);
    expect(mainWin.contentView.children).toContain(view);
    expect(host.list()[0]!.detached).toBe(false);
    host.sync([{ id: a.id, x: 5, y: 5, width: 300, height: 200 }]);
    expect(view.bounds).toEqual({ x: 5, y: 5, width: 300, height: 200 });

    // Reacoplar pelo botão destrói a janela e devolve igual.
    host.detach(a.id);
    const pop2 = popouts.at(-1);
    host.redock(a.id);
    expect(pop2.destroy).toHaveBeenCalled();
    expect(mainWin.contentView.children).toContain(view);
    host.closeAll();
  });
});

describe("BrowserGames — jogos adicionados pelo endereço", () => {
  it("escolhe o melhor ícone declarado no HTML", async () => {
    await setup();
    const { iconLinksFromHtml } = await import("../src/browser-games.ts");
    const html = `
      <link rel="apple-touch-icon" href="/apple.png">
      <link rel="shortcut icon" href="favicon.ico">
      <link href='//cdn.x.com/i-32.png' rel='icon' sizes='32x32'>
      <link rel="icon" type="image/svg+xml" href="/logo.svg">
      <link rel="stylesheet" href="/a.css">
      <link rel="icon" href="javascript:alert(1)">`;
    expect(iconLinksFromHtml(html, "https://jogo.io/jogar/")).toEqual([
      "https://jogo.io/logo.svg",
      "https://cdn.x.com/i-32.png",
      "https://jogo.io/jogar/favicon.ico",
      "https://jogo.io/apple.png",
    ]);
  });

  it("sugere o nome pelo endereço", async () => {
    await setup();
    const { nameFromUrl } = await import("../src/browser-games.ts");
    expect(nameFromUrl("https://lolidle.com/jogar")).toBe("Lolidle");
    expect(nameFromUrl("https://www.play.meujogo.com.br/")).toBe("Meujogo");
    expect(nameFromUrl("https://game.co.uk/x")).toBe("Game");
    expect(nameFromUrl("https://jogo.io")).toBe("Jogo");
  });

  it("adiciona o jogo, abre até 4 contas no endereço dele, troca endereço e remove apagando os logins", async () => {
    const { dir, views, sessions, mainWin } = await setup();
    const { BrowserGames } = await import("../src/browser-games.ts");
    const gameEvents: any[] = [];
    const tabEvents: any[] = [];
    const make = () =>
      new BrowserGames({ dir: join(dir, "bg"), getMainWindow: () => mainWin, onGames: (g) => gameEvents.push(g), onTabs: (id, t) => tabEvents.push([id, t]) });
    const games = make();
    expect(() => games.add("javascript:alert(1)", "")).toThrow("Endereço inválido");
    const lol = games.add("lolidle.com/jogar", "");
    expect(lol).toMatchObject({ name: "Lolidle", url: "https://lolidle.com/jogar" });
    expect(gameEvents.at(-1)).toHaveLength(1);

    // O ícone vem na hora, direto do endereço (sem abrir conta): o maior <link rel="icon"> da página.
    await new Promise((r) => setTimeout(r, 10));
    const probe = sessions.get("tavern-icon-probe");
    expect(probe.fetch.mock.calls.map((c: unknown[]) => c[0])).toEqual(["https://lolidle.com/jogar", "https://lolidle.com/img/f192.png"]);
    expect(games.find(lol.id)!.icon).toMatch(/^data:image\/png;base64,/);
    expect(gameEvents.at(-1)[0].icon).toBe(games.find(lol.id)!.icon);

    const host = games.host(lol.id);
    const ids = [1, 2, 3, 4].map((n) => host.create(null, `Conta ${n}`).id);
    expect(() => host.create(null, "Conta 5")).toThrow("limite de 4");
    expect(views[0].opts.webPreferences.session.partition).toBe(`persist:game-${lol.id}:${ids[0]}`);
    expect(views[0].opts.webPreferences.preload).toBeUndefined();
    expect(views[0].webContents.loadURL).toHaveBeenCalledWith("https://lolidle.com/jogar");

    // Já tem ícone: o favicon informado pela página da conta não troca nada.
    const before = games.find(lol.id)!.icon;
    views[0].webContents.emit("page-favicon-updated", {}, ["https://lolidle.com/outro.png"]);
    await new Promise((r) => setTimeout(r, 10));
    expect(games.find(lol.id)!.icon).toBe(before);

    // Reabrir o app traz o jogo e as contas de volta.
    const again = make();
    again.load();
    expect(again.list().map((g) => g.name)).toEqual(["Lolidle"]);
    expect(again.host(lol.id).list().map((t) => t.name)).toEqual(["Conta 1", "Conta 2", "Conta 3", "Conta 4"]);
    again.closeAll();

    // Novo endereço: as contas vão junto; outro site busca o ícone dele.
    games.update(lol.id, { url: "https://outro.site/play", name: "LoL Idle" });
    expect(games.find(lol.id)).toMatchObject({ name: "LoL Idle", url: "https://outro.site/play" });
    expect(games.find(lol.id)!.icon).toBeUndefined();
    await new Promise((r) => setTimeout(r, 10));
    expect(probe.fetch.mock.calls.map((c: unknown[]) => c[0])).toContain("https://outro.site/img/f192.png");
    expect(games.find(lol.id)!.icon).toMatch(/^data:image\/png;base64,/);
    expect(host.list().every((t) => t.homeUrl === "https://outro.site/play")).toBe(true);

    await games.remove(lol.id);
    expect(games.list()).toEqual([]);
    expect(views.slice(0, 4).every((v: any) => v.webContents.isDestroyed())).toBe(true);
    for (const id of ids) expect(sessions.get(`persist:game-${lol.id}:${id}`).clearStorageData).toHaveBeenCalled();
    expect(() => games.host(lol.id)).toThrow("jogo não encontrado");
  });
});

