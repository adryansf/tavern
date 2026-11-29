/**
 * Jogos de navegador adicionados pela pessoa a partir do endereço (ex.: https://lolidle.com/jogar).
 *
 * Cada jogo aparece no seletor de jogos ao lado do PokéIdle e tem um painel de até 4 contas lado a lado
 * (mesmo layout do Navegador do PokéIdle), cada conta com a sua própria sessão. Não há automação: as páginas
 * são abertas sem preload nem script injetado (veja tabs-host.ts).
 *
 * Arquivos em userData/browser-games/: `games.json` (a lista de jogos) e `<id>.json` (as contas de cada jogo).
 * Sessões: partição `persist:game-<id>:<conta>`.
 */
import { session, type BrowserWindow } from "electron";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeUrl, TabsHost, type OtherTabInfo } from "./tabs-host.ts";

export interface BrowserGame {
  id: string;
  name: string;
  /** Endereço onde as contas abrem. */
  url: string;
  /** Favicon do site como data: URL (capturado da página na primeira vez que ela carrega). */
  icon?: string;
}

export interface BrowserGamesOptions {
  dir: string;
  getMainWindow: () => BrowserWindow | null;
  onGames: (games: BrowserGame[]) => void;
  onTabs: (gameId: string, tabs: OtherTabInfo[]) => void;
  title?: string;
}

export const MAX_GAMES = 20;
export const MAX_ACCOUNTS_PER_GAME = 4;
const ID_RE = /^[a-z0-9]{1,32}$/;
const MAX_ICON_BYTES = 256 * 1024;
const MAX_PAGE_BYTES = 1024 * 1024;

/**
 * Ícones declarados no HTML (`<link rel="icon" ...>`), do mais indicado para o seletor ao menos:
 * maior `sizes` primeiro (SVG conta como o maior), `apple-touch-icon` depois dos ícones comuns.
 */
export function iconLinksFromHtml(html: string, baseUrl: string): string[] {
  const found: Array<{ url: string; score: number }> = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((v) => v !== undefined);
    const rel = (attr("rel") ?? "").toLowerCase().split(/\s+/);
    const href = attr("href");
    if (!href || !(rel.includes("icon") || rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed"))) continue;
    let url: string;
    try {
      url = new URL(href.trim(), baseUrl).toString();
    } catch {
      continue;
    }
    if (!/^https?:/i.test(url)) continue;
    const sizes = (attr("sizes") ?? "").toLowerCase();
    const isSvg = /\.svg(\?|$)/i.test(url) || (attr("type") ?? "").includes("svg");
    const px = sizes === "any" || isSvg ? 512 : Math.max(0, ...sizes.split(/\s+/).map((s) => Number(s.split("x")[0]) || 0));
    const score = (rel.includes("icon") ? 10_000 : 0) + (px || 16);
    found.push({ url, score });
  }
  return [...new Set(found.sort((a, b) => b.score - a.score).map((f) => f.url))];
}

const SECOND_LEVEL = new Set(["com", "net", "org", "co", "gov", "edu", "ac", "gg"]);

/** Nome sugerido a partir do endereço: "https://www.lolidle.com/jogar" → "Lolidle". */
export function nameFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const labels = host.split(".");
    if (labels.length > 1) labels.pop(); // domínio de topo: .com, .io, .br...
    // Sufixos de dois níveis como .com.br e .co.uk: tira a parte genérica também.
    while (labels.length > 1 && SECOND_LEVEL.has(labels.at(-1)!)) labels.pop();
    const word = labels.at(-1) || host;
    return word.charAt(0).toUpperCase() + word.slice(1);
  } catch {
    return "Jogo";
  }
}

const cleanName = (s: unknown) => (typeof s === "string" ? s.trim().slice(0, 40) : "");

export class BrowserGames {
  games: BrowserGame[] = [];
  hosts = new Map<string, TabsHost>();
  opts: BrowserGamesOptions;
  private fetchingIcon = new Set<string>();

  constructor(opts: BrowserGamesOptions) {
    this.opts = opts;
  }

  private get listFile() {
    return join(this.opts.dir, "games.json");
  }

  load(): void {
    if (!existsSync(this.listFile)) return;
    try {
      const raw = JSON.parse(readFileSync(this.listFile, "utf8")) as { games?: unknown };
      if (!Array.isArray(raw.games)) return;
      for (const g of raw.games.slice(0, MAX_GAMES) as Partial<BrowserGame>[]) {
        const url = normalizeUrl(g?.url);
        if (!g || typeof g.id !== "string" || !ID_RE.test(g.id) || !url || this.hosts.has(g.id)) continue;
        const game: BrowserGame = { id: g.id, name: cleanName(g.name) || nameFromUrl(url), url, ...(validIcon(g.icon) ? { icon: g.icon } : {}) };
        this.games.push(game);
        this.makeHost(game).load();
      }
    } catch (e) {
      console.error("browser-games: could not read the game list", e);
    }
  }

  private save(): void {
    try {
      mkdirSync(this.opts.dir, { recursive: true });
      const tmp = `${this.listFile}.${randomUUID()}.tmp`;
      writeFileSync(tmp, JSON.stringify({ games: this.games }, null, 2));
      renameSync(tmp, this.listFile);
    } catch (e) {
      console.error("browser-games: could not save the game list", e);
    }
  }

  private makeHost(game: BrowserGame): TabsHost {
    const host = new TabsHost({
      file: join(this.opts.dir, `${game.id}.json`),
      partition: `game-${game.id}`,
      maxTabs: MAX_ACCOUNTS_PER_GAME,
      title: this.opts.title,
      getMainWindow: this.opts.getMainWindow,
      onChange: (tabs) => this.opts.onTabs(game.id, tabs),
      onFavicon: (_tab, urls, ses) => void this.captureIcon(game.id, urls, ses),
    });
    host.defaultUrl = game.url;
    this.hosts.set(game.id, host);
    return host;
  }

  /**
   * Busca o ícone do site direto pelo endereço do jogo, sem precisar abrir uma conta: lê a página numa sessão
   * descartável (sem cookies), pega os `<link rel="icon">` e, se não houver, tenta `/favicon.ico`.
   */
  async probeIcon(id: string): Promise<void> {
    const game = this.find(id);
    if (!game || game.icon || this.fetchingIcon.has(id)) return;
    this.fetchingIcon.add(id);
    try {
      const ses = session.fromPartition("tavern-icon-probe"); // em memória: some ao fechar o app
      const target = game.url;
      let candidates: string[] = [];
      try {
        const res = await ses.fetch(target, { signal: AbortSignal.timeout(10_000), headers: { accept: "text/html" } });
        const type = res.headers.get("content-type") ?? "";
        if (res.ok && type.includes("html")) {
          const html = Buffer.from(await res.arrayBuffer()).subarray(0, MAX_PAGE_BYTES).toString("utf8");
          candidates = iconLinksFromHtml(html, res.url || target);
        }
      } catch {
        /* página fora do ar: tenta o /favicon.ico */
      }
      candidates.push(new URL("/favicon.ico", target).toString());
      await this.useFirstIcon(id, target, candidates, ses);
    } finally {
      this.fetchingIcon.delete(id);
    }
  }

  /** Reserva: a página de uma conta informou os ícones dela (ex.: o site bloqueou a busca direta). */
  private async captureIcon(id: string, urls: string[], ses: Electron.Session): Promise<void> {
    const game = this.find(id);
    if (!game || game.icon || this.fetchingIcon.has(id)) return;
    this.fetchingIcon.add(id);
    try {
      await this.useFirstIcon(id, game.url, urls, ses);
    } finally {
      this.fetchingIcon.delete(id);
    }
  }

  /** Baixa o primeiro ícone válido da lista e guarda no jogo (se o jogo ainda estiver no mesmo endereço). */
  private async useFirstIcon(id: string, forUrl: string, urls: string[], ses: Electron.Session): Promise<boolean> {
    for (const url of urls.slice(0, 6)) {
      const icon = await downloadIcon(url, ses);
      if (!icon) continue;
      const cur = this.find(id);
      if (!cur || cur.url !== forUrl || cur.icon) return false;
      cur.icon = icon;
      this.save();
      this.opts.onGames(this.list());
      return true;
    }
    return false;
  }

  list(): BrowserGame[] {
    return this.games.map((g) => ({ ...g }));
  }

  find(id: unknown): BrowserGame | undefined {
    return typeof id === "string" ? this.games.find((g) => g.id === id) : undefined;
  }

  host(id: unknown): TabsHost {
    const host = typeof id === "string" ? this.hosts.get(id) : undefined;
    if (!host) throw new Error("jogo não encontrado");
    return host;
  }

  add(rawUrl: unknown, rawName: unknown): BrowserGame {
    if (this.games.length >= MAX_GAMES) throw new Error(`limite de ${MAX_GAMES} jogos`);
    const url = normalizeUrl(rawUrl);
    if (!url) throw new Error("Endereço inválido");
    let id = randomUUID().replace(/-/g, "").slice(0, 12);
    while (this.hosts.has(id)) id = randomUUID().replace(/-/g, "").slice(0, 12);
    const game: BrowserGame = { id, name: cleanName(rawName) || nameFromUrl(url), url };
    this.games.push(game);
    this.save();
    this.makeHost(game).setDefaultUrl(url);
    this.opts.onGames(this.list());
    void this.probeIcon(game.id);
    return { ...game };
  }

  /** Troca nome e/ou endereço. Contas que estavam no endereço antigo passam para o novo (o login continua). */
  update(id: unknown, patch: unknown): BrowserGame {
    const game = this.find(id);
    if (!game) throw new Error("jogo não encontrado");
    const p = (patch && typeof patch === "object" ? patch : {}) as { name?: unknown; url?: unknown };
    if (p.url !== undefined) {
      const url = normalizeUrl(p.url);
      if (!url) throw new Error("Endereço inválido");
      if (new URL(url).origin !== new URL(game.url).origin) delete game.icon; // outro site: outro ícone
      game.url = this.host(id).setDefaultUrl(url);
    }
    if (p.name !== undefined) game.name = cleanName(p.name) || nameFromUrl(game.url);
    this.save();
    this.opts.onGames(this.list());
    if (!game.icon) void this.probeIcon(game.id);
    return { ...game };
  }

  /** Remove o jogo, fecha as contas e apaga os logins dele neste computador. */
  async remove(id: unknown): Promise<void> {
    const game = this.find(id);
    if (!game) return;
    const host = this.hosts.get(game.id)!;
    for (const t of host.list()) await host.remove(t.id); // apaga a sessão de cada conta
    host.closeAll();
    this.hosts.delete(game.id);
    this.games = this.games.filter((g) => g !== game);
    rmSync(join(this.opts.dir, `${game.id}.json`), { force: true });
    this.save();
    this.opts.onGames(this.list());
  }

  /** Abre as contas salvas, para os jogos continuarem rodando mesmo fora da tela. */
  start(): void {
    for (const host of this.hosts.values()) host.start();
    for (const g of this.games) if (!g.icon) void this.probeIcon(g.id); // jogos que ficaram sem ícone
  }

  attachToMainWindow(win: BrowserWindow): void {
    for (const host of this.hosts.values()) host.attachToMainWindow(win);
  }

  closeAll(): void {
    for (const host of this.hosts.values()) host.closeAll();
  }
}

const ICON_TYPES = /^image\/(png|x-icon|vnd\.microsoft\.icon|gif|jpeg|webp|avif|svg\+xml)$/;

function validIcon(v: unknown): v is string {
  const m = typeof v === "string" ? v.match(/^data:([^;]+);base64,[a-z0-9+/=]+$/i) : null;
  return Boolean(m && ICON_TYPES.test(m[1]!.toLowerCase()) && v!.toString().length < MAX_ICON_BYTES * 1.4);
}

/** Baixa um ícone e devolve como data: URL, ou null se não for uma imagem aceitável. */
async function downloadIcon(url: string, ses: Electron.Session): Promise<string | null> {
  try {
    const res = await ses.fetch(url, { signal: AbortSignal.timeout(8000) });
    let type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (type === "image/ico" || type === "image/x-ico") type = "image/x-icon";
    if (!res.ok || !ICON_TYPES.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_ICON_BYTES) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}
