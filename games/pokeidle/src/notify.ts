/**
 * Notificações multi-gateway (Discord e/ou Telegram) + estatísticas diárias.
 *
 * O envio é assíncrono por uma fila: nunca bloqueia o bot e respeita o rate limit (429) de cada gateway.
 */
import fs from "node:fs";
import path from "node:path";
import {
  AbortedError,
  createLogger,
  fmtThousands,
  httpRequest,
  isAbort,
  isDict,
  locale,
  msgs,
  pyFloat,
  pyInt,
  pyMod,
  sleep,
  sorted,
  tx,
  type Dict,
} from "@tavern/core";
import { ITEM_LABELS } from "./session-stats.ts";

const log = createLogger("notify");

const m = msgs({
  linhas: {
    pt: "⭐ XP: **{xp}**\n💰 Ouro: **{gold}**\n⚔️ Kills: {kills}\n💎 Raros: {raros}",
    en: "⭐ XP: **{xp}**\n💰 Gold: **{gold}**\n⚔️ Kills: {kills}\n💎 Rare: {raros}",
    es: "⭐ XP: **{xp}**\n💰 Oro: **{gold}**\n⚔️ Kills: {kills}\n💎 Raros: {raros}",
  },
  total: { pt: "Total", en: "Total", es: "Total" },
  titulo: { pt: "📊 Relatório diário — {data}", en: "📊 Daily report — {data}", es: "📊 Informe diario — {data}" },
  resumo: { pt: "Resumo do dia por conta.", en: "Daily summary by account.", es: "Resumen del día por cuenta." },
  semAtividade: { pt: "Sem atividade no período.", en: "No activity in this period.", es: "Sin actividad en el período." },
  nenhum: { pt: "nenhum", en: "none", es: "ninguno" },
});

export const RED = 0xe74c3c;
export const GREEN = 0x2ecc71;
export const GOLD = 0xf1c40f;
export const BLUE = 0x3498db;
export const TELEGRAM_API_BASE = "https://api.telegram.org";

/** Limites de embed do Discord: passar de qualquer um faz o webhook responder 400 e a mensagem some só lá. */
export const DISCORD_LIMITS = { title: 256, description: 4096, fieldName: 256, fieldValue: 1024, fields: 25, total: 6000 };
/** Limite de texto de uma mensagem do Telegram. */
export const TELEGRAM_MAX_TEXT = 4096;

function clip(text: unknown, max: number): string {
  const s = String(text ?? "");
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/**
 * Embed dentro das regras do Discord: campos com nome/valor vazios viram "—" (vazio dá 400), textos cortados no limite,
 * no máximo 25 campos e 6000 caracteres no total, descrição vazia omitida e thumbnail só com URL http(s).
 */
export function discordSafeEmbed(embed: Dict): Dict {
  const L = DISCORD_LIMITS;
  const out: Dict = { ...embed };
  let budget = L.total;
  const take = (text: unknown, max: number): string => {
    const v = clip(text, Math.max(1, Math.min(max, budget)));
    budget -= v.length;
    return v;
  };
  const title = String(embed.title ?? "").trim();
  if (title) out.title = take(title, L.title);
  else delete out.title;
  const desc = String(embed.description ?? "").trim();
  if (desc && budget > 0) out.description = take(desc, L.description);
  else delete out.description;
  if (Array.isArray(embed.fields) && embed.fields.length > 0) {
    const fields: Dict[] = [];
    for (const f of embed.fields.slice(0, L.fields)) {
      if (budget < 2) break;
      const name = take(String(f?.name ?? "").trim() || "—", L.fieldName);
      const value = take(String(f?.value ?? "").trim() || "—", L.fieldValue);
      fields.push({ name, value, inline: Boolean(f?.inline) });
    }
    out.fields = fields;
  } else {
    delete out.fields;
  }
  const thumb = out.thumbnail?.url;
  if (thumb !== undefined) {
    try {
      const u = new URL(String(thumb));
      if (u.protocol === "http:" || u.protocol === "https:") out.thumbnail = { url: u.toString() };
      else delete out.thumbnail;
    } catch {
      delete out.thumbnail;
    }
  }
  return out;
}

/** Resumo curto da resposta de erro de um gateway, para o log (sem segredos: só o corpo da resposta). */
function errorSnippet(r: { text: () => string }): string {
  try {
    const t = r.text().replace(/\s+/g, " ").trim();
    return t ? `: ${t.slice(0, 200)}` : "";
  } catch {
    return "";
  }
}


export function fmtDuration(seconds: number): string {
  const s = Math.trunc(Math.max(seconds, 0));
  const h = Math.floor(s / 3600);
  const rem = s % 3600;
  const m = Math.floor(rem / 60);
  const sec = rem % 60;
  if (h) return `${h}h${String(m).padStart(2, "0")}min`;
  if (m) return `${m}min${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Escapa HTML e converte negrito Markdown (**texto**) em <b>texto</b> para o Telegram. */
export function _mdToTgHtml(text: string): string {
  const escaped = escapeHtml(String(text ?? ""));
  return escaped.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}

/** Formata um embed padrão do bot em mensagem HTML limpa para o Telegram. */
export function embedToTelegramHtml(embed: Dict): string {
  const lines: string[] = [];
  const title = String(embed.title || "").trim();
  const desc = String(embed.description || "").trim();
  if (title) {
    lines.push(`<b>${escapeHtml(title)}</b>`);
  }
  if (desc) {
    lines.push(_mdToTgHtml(desc));
  }
  const fields = embed.fields || [];
  if (Array.isArray(fields) && fields.length > 0) {
    for (const f of fields) {
      const name = escapeHtml(String(f.name || ""));
      const val = _mdToTgHtml(String(f.value || ""));
      if (val.includes("\n")) {
        lines.push(`\n<b>${name}</b>\n${val}`);
      } else {
        lines.push(`• <b>${name}:</b> ${val}`);
      }
    }
  }
  const text = lines.join("\n").trim();
  // Corta no limite sem quebrar uma tag/entidade no meio: se o corte cair dentro de uma, volta para antes dela.
  if (text.length <= TELEGRAM_MAX_TEXT) return text;
  let cut = text.slice(0, TELEGRAM_MAX_TEXT - 64); // folga para fechar tags abertas e o "…"
  const lt = cut.lastIndexOf("<");
  if (lt > cut.lastIndexOf(">")) cut = cut.slice(0, lt);
  const amp = cut.lastIndexOf("&");
  if (amp > cut.lastIndexOf(";")) cut = cut.slice(0, amp);
  return _closeTgTags(cut) + "…";
}

/** Fecha <b> aberto que sobrou depois de cortar a mensagem do Telegram (HTML inválido = 400). */
function _closeTgTags(html: string): string {
  const opens = (html.match(/<b>/g) ?? []).length;
  const closes = (html.match(/<\/b>/g) ?? []).length;
  return opens > closes ? html + "</b>".repeat(opens - closes) : html;
}

export class AsyncQueue<T> {
  items: T[] = [];
  maxSize: number;
  waiters: Array<(v: T) => void> = [];

  constructor(maxSize = 0) {
    this.maxSize = maxSize;
  }

  empty(): boolean {
    return this.items.length === 0;
  }

  get length(): number {
    return this.items.length;
  }

  putNowait(item: T): void {
    if (this.waiters.length > 0) {
      const w = this.waiters.shift()!;
      w(item);
      return;
    }
    if (this.maxSize > 0 && this.items.length >= this.maxSize) {
      throw new Error("QueueFull");
    }
    this.items.push(item);
  }

  getNowait(): T {
    if (this.items.length === 0) {
      throw new Error("QueueEmpty");
    }
    return this.items.shift()!;
  }

  get(signal?: AbortSignal): Promise<T> {
    if (this.items.length > 0) {
      return Promise.resolve(this.items.shift()!);
    }
    if (signal?.aborted) {
      return Promise.reject(new AbortedError());
    }
    return new Promise<T>((resolve, reject) => {
      const onItem = (item: T) => {
        signal?.removeEventListener("abort", onAbort);
        resolve(item);
      };
      const onAbort = () => {
        const idx = this.waiters.indexOf(onItem);
        if (idx !== -1) this.waiters.splice(idx, 1);
        reject(new AbortedError());
      };
      this.waiters.push(onItem);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }
}

export interface NotifierStore {
  getSetting(key: string): string;
  addNotification?(
    title: string,
    message?: string,
    opts?: { level?: string; fields?: Array<{ name: string; value: string }> },
  ): unknown;
}

export interface NotifierOptions {
  discordEnabled?: boolean;
  telegramToken?: string | null;
  telegramChatId?: string | null;
  telegramEnabled?: boolean;
  store?: NotifierStore | null;
}

export class Notifier {
  url: string;
  discordEnabled: boolean;
  telegramToken: string;
  telegramChatId: string;
  telegramEnabled: boolean;
  _store: NotifierStore | null;
  _queue: AsyncQueue<Dict> = new AsyncQueue<Dict>(200);

  constructor(url: string | null = null, opts: NotifierOptions = {}) {
    this.url = (url || "").trim();
    this.discordEnabled = Boolean(opts.discordEnabled ?? true);
    this.telegramToken = (opts.telegramToken ?? "").trim();
    this.telegramChatId = (opts.telegramChatId ?? "").trim();
    this.telegramEnabled = Boolean(opts.telegramEnabled ?? true);
    this._store = opts.store ?? null;
  }

  static fromStore(store: NotifierStore): Notifier {
    return new Notifier(store.getSetting("discord_webhook"), {
      discordEnabled: store.getSetting("discord_enabled") !== "0",
      telegramToken: store.getSetting("telegram_bot_token"),
      telegramChatId: store.getSetting("telegram_chat_id"),
      telegramEnabled: store.getSetting("telegram_enabled") !== "0",
      store,
    });
  }

  applyStore(store: NotifierStore): void {
    this._store = store;
    this.url = store.getSetting("discord_webhook").trim();
    this.discordEnabled = store.getSetting("discord_enabled") !== "0";
    this.telegramToken = store.getSetting("telegram_bot_token").trim();
    this.telegramChatId = store.getSetting("telegram_chat_id").trim();
    this.telegramEnabled = store.getSetting("telegram_enabled") !== "0";
  }

  get discordConfigured(): boolean {
    return Boolean(this.url);
  }

  get discordActive(): boolean {
    return Boolean(this.url && this.discordEnabled);
  }

  get telegramConfigured(): boolean {
    return Boolean(this.telegramToken && this.telegramChatId);
  }

  get telegramActive(): boolean {
    return Boolean(this.telegramToken && this.telegramChatId && this.telegramEnabled);
  }

  get enabled(): boolean {
    return this.discordActive || this.telegramActive;
  }

  /**
   * Enfileira uma notificação (sem await) e grava na Central de Notificações do painel.
   * `thumbnailOrOpts` aceita URL de thumbnail (string | null) ou objeto `{ thumbnail?, targets? }`.
   */
  send(
    title: string,
    description = "",
    color = BLUE,
    fields: Array<[string, string, boolean]> | null = null,
    thumbnailOrOpts:
      | string
      | null
      | { thumbnail?: string | null; targets?: Iterable<string> | null } = null,
    opts?: { targets?: Iterable<string> | null },
  ): void {
    const thumbnail =
      typeof thumbnailOrOpts === "string"
        ? thumbnailOrOpts
        : isDict(thumbnailOrOpts)
          ? (thumbnailOrOpts.thumbnail ?? null)
          : null;
    const rawTargets = opts?.targets ?? (isDict(thumbnailOrOpts) ? thumbnailOrOpts.targets : null);
    const targets = rawTargets != null ? new Set(rawTargets) : null;
    if (this._store !== null && typeof this._store.addNotification === "function") {
      const level = color === RED ? "error" : color === GREEN ? "ok" : color === GOLD ? "warn" : "info";
      const plainFields = (fields ?? []).map(([name, value]) => ({ name, value }));
      try {
        this._store.addNotification(title, description, { level, fields: plainFields });
      } catch {
        // falha no histórico não interrompe envio
        log.debug("falha ao salvar notificação no banco");
      }
    }
    if (targets === null) {
      if (!this.enabled) return;
    } else if (
      !(targets.has("discord") && this.discordConfigured) &&
      !(targets.has("telegram") && this.telegramConfigured)
    ) {
      return; // nenhum dos destinos pedidos está configurado (antes só desistia se pedisse os dois)
    }
    const embed: Dict = {
      title,
      description,
      color,
      timestamp: new Date().toISOString(),
    };
    if (fields && fields.length > 0) {
      embed.fields = fields.map(([name, value, inline]) => ({ name, value, inline }));
    }
    if (thumbnail) {
      embed.thumbnail = { url: thumbnail };
    }
    const item: Dict = { embeds: [embed] }; // sem "username": vale o nome/avatar que o usuário configurou no Discord
    if (targets !== null) {
      item._targets = [...targets];
    }
    try {
      this._queue.putNowait(item);
    } catch {
      log.warn("fila de notificações cheia; mensagem descartada");
    }
  }

  /** POST com nova tentativa em 429 (espera o retry_after), 5xx e erro de rede; 4xx é definitivo (só registra). */
  async _post(
    gateway: string,
    url: string,
    body: string,
    retryAfter: (j: any) => unknown,
    signal?: AbortSignal,
  ): Promise<boolean> {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const r = await httpRequest(url, {
          method: "POST",
          headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) },
          body,
          timeout: 15,
          signal,
        });
        if (r.status === 429) {
          let retry = 1.0;
          try {
            retry = pyFloat(retryAfter(r.json()) ?? r.headers["retry-after"] ?? 1, 1);
          } catch {
            // ignore
          }
          await sleep(Math.min(Math.max(retry, 0), 60) + 0.2, signal);
          continue;
        }
        if (r.status >= 500) {
          log.warn(`${gateway} respondeu HTTP ${r.status}, tentativa ${attempt + 1}`);
          await sleep(2 * (attempt + 1), signal);
          continue;
        }
        if (r.status >= 400) {
          log.warn(`${gateway} respondeu HTTP ${r.status}${errorSnippet(r)}`);
          return false;
        }
        return true;
      } catch (e) {
        if (isAbort(e)) throw e;
        const name = e instanceof Error ? e.name : typeof e;
        log.warn(`falha ao enviar ${gateway} (${name}), tentativa ${attempt + 1}`);
        await sleep(2 * (attempt + 1), signal);
      }
    }
    return false;
  }

  async _postDiscord(embeds: Dict[], signal?: AbortSignal): Promise<boolean> {
    if (!this.url || embeds.length === 0) return false;
    const body = JSON.stringify({ embeds: embeds.slice(0, 10).map(discordSafeEmbed) });
    return this._post("webhook Discord", this.url, body, (j) => j?.retry_after, signal);
  }

  async _postTelegram(embeds: Dict[], signal?: AbortSignal): Promise<boolean> {
    if (!this.telegramToken || !this.telegramChatId || embeds.length === 0) return false;
    const text = embedToTelegramHtml(embeds[0]!);
    if (!text) return false;
    const apiUrl = `${TELEGRAM_API_BASE}/bot${this.telegramToken}/sendMessage`;
    const body = JSON.stringify({
      chat_id: this.telegramChatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    });
    return this._post("Telegram", apiUrl, body, (j) => j?.parameters?.retry_after ?? j?.retry_after, signal);
  }

  /** Para quais gateways esta mensagem vai, conforme a configuração no momento do envio. */
  _gatewaysFor(item: Dict): Array<"discord" | "telegram"> {
    const targets: Set<string> | null = "_targets" in item ? new Set(item._targets) : null;
    const out: Array<"discord" | "telegram"> = [];
    if (targets !== null ? targets.has("discord") && this.discordConfigured : this.discordActive) out.push("discord");
    if (targets !== null ? targets.has("telegram") && this.telegramConfigured : this.telegramActive) out.push("telegram");
    return out;
  }

  /**
   * Worker: esvazia a fila para sempre (rodar em paralelo com o bot).
   * Cada gateway tem a sua fila e o seu ritmo: um Discord lento, fora do ar ou em rate limit não atrasa nem derruba o
   * Telegram (e vice-versa). Fica de pé mesmo sem gateway configurado: eles podem ser definidos depois, pelo painel.
   */
  async run(signal?: AbortSignal): Promise<void> {
    const lanes = {
      discord: new AsyncQueue<Dict[]>(200),
      telegram: new AsyncQueue<Dict[]>(200),
    };
    const lane = async (gw: "discord" | "telegram") => {
      const q = lanes[gw];
      while (!signal?.aborted) {
        const embeds = await q.get(signal);
        if (gw === "discord") await this._postDiscord(embeds, signal);
        else await this._postTelegram(embeds, signal);
        await sleep(0.5, signal); // espaçamento entre mensagens do mesmo gateway
      }
    };
    const dispatch = async () => {
      while (!signal?.aborted) {
        const item = await this._queue.get(signal);
        const embeds: Dict[] = item.embeds || [];
        for (const gw of this._gatewaysFor(item)) {
          try {
            lanes[gw].putNowait(embeds);
          } catch {
            log.warn(`fila do ${gw} cheia; mensagem descartada`);
          }
        }
      }
    };
    await Promise.all([dispatch(), lane("discord"), lane("telegram")]);
  }
}

export interface DailyStatsOptions {
  path?: string | null;
  reportHour?: number | null;
  tzName?: string | null;
}

/** XP, ouro, kills e itens raros por conta no período corrente (persistido em JSON). */
export class DailyStats {
  path: string;
  reportHour: number;
  /** IANA timezone name, or null for fixed UTC-3 fallback. */
  tz: string | null;
  _dirty = false;
  period: string;
  accounts: Record<string, Dict> = {};

  constructor(
    pathOrOpts: string | DailyStatsOptions | null = null,
    reportHour: number | null = null,
    tzName: string | null = null,
  ) {
    let filePath: string | null = null;
    let rHour: number | null = reportHour;
    let tz: string | null = tzName;
    if (isDict(pathOrOpts)) {
      filePath = pathOrOpts.path ?? null;
      rHour = pathOrOpts.reportHour ?? null;
      tz = pathOrOpts.tzName ?? null;
    } else {
      filePath = pathOrOpts;
    }
    // Sem import.meta: o app desktop empacota o core em CommonJS. O runtime sempre passa um caminho.
    this.path = filePath || process.env.DAILY_FILE || path.join(process.cwd(), "daily_state.json");
    this.reportHour = pyMod(rHour ?? 0, 24);
    this.tz = _loadTz(tz || "America/Sao_Paulo");
    this.period = this.currentPeriod();
    try {
      const raw = fs.readFileSync(this.path, "utf8");
      const d = JSON.parse(raw);
      if (isDict(d) && isDict(d.accounts)) {
        this.period = String(d.period || this.period);
        this.accounts = d.accounts;
      }
    } catch (e: any) {
      if (e?.code !== "ENOENT") {
        log.warn(`daily_state ilegível (${e}); começando do zero`);
      }
    }
  }

  /**
   * Muda hora de virada do dia e fuso (painel). O período em andamento continua com o rótulo do novo horário, sem
   * relatório extra nem contadores zerados (antes, mudar às 03h para virar às 06h fazia o período "voltar" um dia,
   * mandava um relatório parcial na hora e outro, com outra data, às 06h). Se o período já tinha vencido pelo horário
   * antigo, nada muda aqui: o relatório pendente sai no próximo rollOver, como sairia sem a mudança.
   */
  setSchedule(reportHour: number, tzName: string | null): void {
    const stillCurrent = this.period === this.currentPeriod();
    const hour = pyMod(pyInt(reportHour), 24);
    const tz = _loadTz(tzName || "America/Sao_Paulo");
    if (hour === this.reportHour && tz === this.tz) return;
    this.reportHour = hour;
    this.tz = tz;
    if (stillCurrent) {
      this.period = this.currentPeriod();
      this._dirty = true;
    }
  }

  // --- período
  currentPeriod(nowMs: number = Date.now()): string {
    let year: number;
    let month: number;
    let day: number;
    let hour: number;
    if (this.tz !== null) {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: this.tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(nowMs));
      const map: Record<string, string> = {};
      for (const p of parts) map[p.type] = p.value;
      year = pyInt(map.year);
      month = pyInt(map.month);
      day = pyInt(map.day);
      hour = pyInt(map.hour) % 24;
    } else {
      const d = new Date(nowMs - 3 * 3_600_000);
      year = d.getUTCFullYear();
      month = d.getUTCMonth() + 1;
      day = d.getUTCDate();
      hour = d.getUTCHours();
    }
    return new Date(Date.UTC(year, month - 1, day, hour - this.reportHour)).toISOString().slice(0, 10);
  }

  // --- contadores
  _acc(name: string): Dict {
    let a = this.accounts[name];
    if (!a) {
      const items: Record<string, number> = {};
      for (const k of Object.keys(ITEM_LABELS)) items[k] = 0;
      a = { xp: 0, gold: 0, kills: 0, items };
      this.accounts[name] = a;
    }
    return a;
  }

  addKill(name: string, xp: number, gold: number): void {
    const a = this._acc(name);
    a.xp += pyInt(xp || 0);
    a.gold += pyInt(gold || 0);
    a.kills += 1;
    this._dirty = true;
  }

  /** Soma n itens raros e devolve o total do período para aquele item. */
  addItem(name: string, key: string, n: number): number {
    const items = this._acc(name).items;
    items[key] = (items[key] ?? 0) + n;
    this._dirty = true;
    this.save();
    return items[key];
  }

  // --- persistência
  save(): void {
    this._dirty = false;
    try {
      const dir = path.dirname(this.path);
      const tmp = path.join(dir, `.daily_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify({ period: this.period, accounts: this.accounts }), "utf8");
      fs.renameSync(tmp, this.path);
    } catch (e) {
      log.warn(`não consegui gravar ${this.path}: ${e}`);
    }
  }

  // --- relatório
  hasData(): boolean {
    return Object.values(this.accounts).some(
      (a) => Boolean(a.kills) || Object.values(a.items ?? {}).some((v) => Boolean(v)),
    );
  }

  sendReport(notifier: Notifier): void {
    const fields: Array<[string, string, boolean]> = [];
    let totXp = 0;
    let totGold = 0;
    let totKills = 0;
    const totItems: Record<string, number> = {};
    for (const k of Object.keys(ITEM_LABELS)) totItems[k] = 0;
    for (const [name, a] of sorted(Object.entries(this.accounts), (kv) => kv[0])) {
      totXp += a.xp;
      totGold += a.gold;
      totKills += a.kills;
      for (const [k, v] of Object.entries(a.items ?? {})) {
        totItems[k] = (totItems[k] ?? 0) + (v as number);
      }
      fields.push([
        name,
        tx(m.linhas, { xp: fmtThousands(a.xp), gold: fmtThousands(a.gold), kills: fmtThousands(a.kills), raros: _itemsText(a.items ?? {}) }),
        true,
      ]);
    }
    if (Object.keys(this.accounts).length > 1) {
      fields.push([
        tx(m.total),
        tx(m.linhas, { xp: fmtThousands(totXp), gold: fmtThousands(totGold), kills: fmtThousands(totKills), raros: _itemsText(totItems) }),
        false,
      ]);
    }
    notifier.send(
      tx(m.titulo, { data: _brDate(this.period) }),
      tx(fields.length > 0 ? m.resumo : m.semAtividade),
      BLUE,
      fields,
    );
  }

  /** Se o período mudou: envia o relatório do anterior e zera. */
  rollOver(notifier: Notifier): void {
    const nowPeriod = this.currentPeriod();
    if (nowPeriod === this.period) return;
    if (this.hasData()) {
      this.sendReport(notifier);
    }
    this.period = nowPeriod;
    this.accounts = {};
    this.save();
  }

  async run(notifier: Notifier, signal?: AbortSignal): Promise<void> {
    while (!signal?.aborted) {
      this.rollOver(notifier);
      if (this._dirty) this.save();
      await sleep(30, signal);
    }
  }
}

export function _itemsText(items: Record<string, number>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(items)) {
    if (v) parts.push(`${ITEM_LABELS[k] ?? k} ×${v}`);
  }
  return parts.length > 0 ? parts.join(", ") : tx(m.nenhum);
}

export function _brDate(period: string): string {
  const parts = period.split("-");
  if (parts.length !== 3) return period;
  const [y, mo, d] = parts;
  if (locale() === "pt-BR") return `${d}/${mo}/${y}`;
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (Number.isNaN(date.getTime())) return `${d}/${mo}/${y}`;
  // data do relatório no formato do idioma do app
  return date.toLocaleDateString(locale(), { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
}

export function _loadTz(name: string): string | null {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return name;
  } catch {
    log.warn(`fuso ${name} indisponível; usando UTC-3`);
    return null;
  }
}
