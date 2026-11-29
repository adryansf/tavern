import {
  TaskGroup,
  Mutex,
  callLater,
  createLogger,
  fmtThousands,
  isDict,
  isNum,
  msgs,
  now,
  pyFloat,
  pyInt,
  pyRound,
  sleep,
  sorted,
  truthy,
  tx,
  type Dict,
} from "@tavern/core";
import { ITEM_NAMES, itemMeta } from "./data/game-data.ts";
import { displayName, isZmoveItem, itemIconPath, itemName } from "./item-labels.ts";
import { MarketError } from "./market.ts";
import { BLUE, GREEN, RED, GOLD, type Notifier } from "./notify.ts";
import { collect, gameDayKey } from "./market-stats.ts";
import { itemRows } from "./telemetry.ts";
import type { AccountConnection } from "./connection.ts";
import type { AccountManager } from "./manager.ts";
import type { Store } from "./store.ts";

const tm = msgs({
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  linhaLog: { pt: "{qty}× {label} a {preco} {moeda} (#{id})", en: "{qty}× {label} at {preco} {moeda} (#{id})", es: "{qty}× {label} a {preco} {moeda} (#{id})" },
  erroCompraTitulo: { pt: "❌ Erro na compra do Mercado ({nick})", en: "❌ Market purchase error ({nick})", es: "❌ Error en la compra del Mercado ({nick})" },
  erroCompra: { pt: "Falha ao comprar **{qty}× {label}** (#{id}).", en: "Failed to buy **{qty}× {label}** (#{id}).", es: "Error al comprar **{qty}× {label}** (#{id})." },
  status: { pt: "Status", en: "Status", es: "Estado" },
  motivo: { pt: "Motivo", en: "Reason", es: "Motivo" },
  recusadoServidor: { pt: "recusado pelo servidor", en: "refused by the server", es: "rechazado por el servidor" },
  sniperComprou: { pt: "✅ Sniper comprou: {label}", en: "✅ Sniper bought: {label}", es: "✅ Sniper compró: {label}" },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  quantidade: { pt: "Quantidade", en: "Quantity", es: "Cantidad" },
  gasto: { pt: "Gasto", en: "Spent", es: "Gastado" },
  total: { pt: "Total", en: "Total", es: "Total" },
  nContas: { pt: " ({n} contas)", en: " ({n} accounts)", es: " ({n} cuentas)" },
  nenhumaOnline: {
    pt: "nenhuma conta online para consultar o mercado",
    en: "no account online to check the market",
    es: "ninguna cuenta en línea para consultar el mercado",
  },
  escolhidaOffline: { pt: "a conta escolhida está offline", en: "the chosen account is offline", es: "la cuenta elegida está desconectada" },
  qualquerPokemon: { pt: "Qualquer Pokémon", en: "Any Pokémon", es: "Cualquier Pokémon" },
  alertaLinha: { pt: "**{qtd}×** a **{preco}** {moeda} — {vendedor}", en: "**{qtd}×** at **{preco}** {moeda} — {vendedor}", es: "**{qtd}×** a **{preco}** {moeda} — {vendedor}" },
  alertaTitulo: { pt: "🛒 Alerta de mercado: {desc}", en: "🛒 Market alert: {desc}", es: "🛒 Alerta de mercado: {desc}" },
  contaConsulta: { pt: "Conta da consulta", en: "Account used to check", es: "Cuenta de la consulta" },
  tetoRegra: { pt: "Teto da regra", en: "Rule price cap", es: "Tope de la regla" },
  otimoVender: { pt: "💰 Ótimo para vender: {name}", en: "💰 Great time to sell: {name}", es: "💰 Buen momento para vender: {name}" },
  otimoVenderDesc: {
    pt: "Menor preço **{floor}** {moeda} — **+{pct}%** sobre a média de 7 dias ({avg}).",
    en: "Lowest price **{floor}** {moeda} — **+{pct}%** over the 7-day average ({avg}).",
    es: "Precio más bajo **{floor}** {moeda} — **+{pct}%** sobre el promedio de 7 días ({avg}).",
  },
  voceTem: { pt: "Você tem", en: "You have", es: "Tienes" },
  unidades: { pt: "{n} un.", en: "{n} units", es: "{n} u." },
  valorMenorPreco: { pt: "Valor no menor preço", en: "Value at lowest price", es: "Valor al precio más bajo" },
  contas: { pt: "Contas", en: "Accounts", es: "Cuentas" },
  comprador: { pt: "Comprador", en: "Buyer", es: "Comprador" },
  voceRecebeu: { pt: "Você recebeu", en: "You received", es: "Recibiste" },
  anuncio: { pt: "anúncio", en: "listing", es: "anuncio" },
  vendido: { pt: "💸 Vendido: {desc}", en: "💸 Sold: {desc}", es: "💸 Vendido: {desc}" },
  por: { pt: "Por **{preco}**.", en: "For **{preco}**.", es: "Por **{preco}**." },
  vendidoLog: { pt: "vendido: {desc} por {preco}", en: "sold: {desc} for {preco}", es: "vendido: {desc} por {preco}" },
  maisVendas: { pt: "💸 Mais {n} vendas em {nick}", en: "💸 {n} more sales on {nick}", es: "💸 {n} ventas más en {nick}" },
  vejaVendas: { pt: "Veja em Mercado → Vendas.", en: "See Market → Sales.", es: "Míralo en Mercado → Ventas." },
});
const log = createLogger("market");
const size = (x: any) => (x instanceof Set ? x.size : x.length);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const contains = (c: any, v: any) =>
  c instanceof Set ? c.has(v) : Array.isArray(c) ? c.includes(v) : Object.hasOwn(c, v);
export const TICK_S = 4,
  ITENS_TTL_S = 8,
  MEDIAS_TTL_S = 300,
  OVERVIEW_TTL_S = 20,
  SNAPSHOT_EVERY_S = 1800;
export const MIN_POLL_S = 5,
  DEFAULT_POLL_S = 10,
  MAX_WAIT_S = 200,
  ALERT_MIN_CHECK_S = 30;
export const SELL_CHECK_S = 120,
  SELL_COOLDOWN_S = 21600,
  SELL_RISE = 0.25,
  SELL_MIN_SOLD = 3;
export const COLLECT_EVERY_S = 60,
  SALE_CHECK_S = 60,
  NO_BUDGET_CAP = 10 ** 15,
  WIN_BATCH_S = 3;
export const SITE = "https://pokeidle.io";
export const PT_NAMES: Record<number, string> = {
  70011: "Fragmento de Chave",
  70012: "Fragmento de Shiny Stone",
  70013: "Fragmento de Bicicleta",
};
export const DEFAULT_DAY_TZ = "America/Sao_Paulo";
const _dayFormatters = new Map<string, Intl.DateTimeFormat>();
/**
 * Dia (AAAA-MM-DD) no fuso do relatório (`report_tz`), não em UTC: o orçamento diário das regras e as séries por
 * dia viram à meia-noite local. Fuso inválido cai no padrão.
 */
export function todayKey(seconds = now(), tz: string | null | undefined = DEFAULT_DAY_TZ) {
  const zone = tz || DEFAULT_DAY_TZ;
  let fmt = _dayFormatters.get(zone);
  if (!fmt) {
    try {
      fmt = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
    } catch {
      return todayKey(seconds, DEFAULT_DAY_TZ);
    }
    _dayFormatters.set(zone, fmt);
  }
  return fmt.format(new Date(seconds * 1000));
}
export function threshold(spec: Dict, avg: number | null) {
  const limits = [];
  const maxP = pyInt(spec.max_price || 0, 0);
  if (maxP > 0) limits.push(maxP);
  const pct = pyFloat(spec.below_avg_pct || 0, 0);
  if (pct > 0 && avg && avg > 0) limits.push(Math.trunc(avg * (1 - pct / 100)));
  return limits.length ? Math.min(...limits) : 0;
}
export function pickCandidates(
  listings: Dict[],
  thr: number,
  myNick: string,
  dead: Record<number, number>,
  seconds = now(),
) {
  return sorted(
    (listings ?? []).filter((a) => {
      const price = pyInt(a.preco, NaN),
        id = pyInt(a.id, NaN);
      return (
        Number.isFinite(id) &&
        price >= 1 &&
        price <= thr &&
        (a.estado == null || a.estado === "aberto") &&
        !a.comprador &&
        String(a.vendedor || "").toLowerCase() !== (myNick || "").toLowerCase() &&
        !(dead[id] > seconds)
      );
    }),
    (a) => [Number(a.preco), Number(a.compravelEm || 0)],
  );
}
export function fmtN(n: number) {
  return fmtThousands(Math.trunc(n)).replaceAll(",", ".");
}
export function ruleAccountIds(spec: Dict): number[] {
  return [...new Set<number>((spec.account_ids ?? []).map(Number))];
}
export function planQty(listing: Dict, spec: Dict, balance: number, remainingBudget: number) {
  return Math.max(
    0,
    Math.min(
      listing.tipo === "pokemon" ? 1 : Number(listing.qtd || 1),
      spec.qty_max > 0 ? spec.qty_max : Infinity,
      Math.floor(balance / listing.preco),
      Math.floor(remainingBudget / listing.preco),
    ),
  );
}
export function _isRare(category: string, rare: boolean) {
  return rare && !["stone", "heal", "revive"].includes(category);
}
export function sellPremium(floor: number | null, avg: number | null, sold: number | null, pct: number) {
  if (!floor || !avg || avg <= 0 || floor < avg * 0.1 || (sold || 0) < SELL_MIN_SOLD) return null;
  const prem = floor / avg - 1;
  return prem >= pct ? prem : null;
}
export class MarketService {
  manager: AccountManager;
  store: Store;
  notifier: Notifier;
  _itens: Dict = {};
  _itensAt = 0;
  _medias: Dict = {};
  _mediasDias = 7;
  _mediasAt = 0;
  _ovLock = new Mutex();
  _dead: Record<number, number> = {};
  _lastLoopErr = "";
  _inflight = new Set<string>();
  _reserved: Record<string, number> = {};
  _notified: Record<number, Set<number>> = {};
  _lastCheck: Record<number, number> = {};
  _group = new TaskGroup();
  get _tasks() {
    return this._group.tasks;
  }
  _wins: Dict = {};
  _usdPerGem: [number, number | null] = [0, null];
  _nameIds: [number, Dict] = [0, {}];
  _shinyCache: Dict = {};
  _sellAlerted: Dict = {};
  _sellAt = 0;
  _saleAt = 0;
  _collectAt = 0;
  SHINY_TTL_S = 3600;
  SHINY_PER_CALL = 6;
  constructor(manager: AccountManager, store: Store, notifier: Notifier) {
    this.manager = manager;
    this.store = store;
    this.notifier = notifier;
  }
  /** Dia corrente no fuso do relatório (ver todayKey). */
  _today(seconds = now()): string {
    return todayKey(seconds, this.store.reportTz());
  }
  _maybeSnipe(rule: Dict, conn: AccountConnection, listing: Dict) {
    const id = pyInt(listing.id),
      acc = conn.acc.index,
      slot = id + ":" + acc,
      key = rule.id + ":" + acc;
    if (conn.automationPaused || this._inflight.has(slot)) return;
    const spec = rule.spec;
    const balance = Number(conn.estado[spec.moeda === "orb" ? "orbs" : "gold"] || 0);
    const spent = this.store.accountSpent(rule.id, acc, this._today()) + (this._reserved[key] || 0);
    const qty = planQty(
      listing,
      spec,
      balance,
      spec.budget_daily > 0 ? spec.budget_daily - spent : NO_BUDGET_CAP,
    );
    if (!qty) return;
    const cost = Number(listing.preco) * qty;
    this._inflight.add(slot);
    this._reserved[key] = (this._reserved[key] || 0) + cost;
    this._group.spawn("snipe" + id, (s) => this._buy(rule, conn, listing, qty, cost, AbortSignal.any([s, conn._automaticActions.signal])));
  }
  async _buy(
    rule: Dict,
    conn: AccountConnection,
    listing: Dict,
    qty: number,
    cost: number,
    signal = this._group.signal,
  ) {
    const id = pyInt(listing.id),
      rid = rule.id,
      acc = conn.acc.index,
      key = rid + ":" + acc;
    const spec = rule.spec,
      moeda = spec.moeda || "gold",
      label = this.describe(spec),
      epoch = conn.automationGeneration;
    let status = "erro",
      detail = "",
      paid = 0;
    let late: Promise<Dict | null> | null = null;
    const allowed = () =>
      !signal.aborted &&
      !conn.automationPaused &&
      epoch === conn.automationGeneration &&
      conn.market.online &&
      this.store.getRule(rid)?.enabled &&
      this.store.getSetting("sniper_enabled") === "1";
    try {
      const due = Number(listing.compravelEm || 0),
        wait = (due - conn.market.serverNowMs()) / 1000;
      if (wait > MAX_WAIT_S) {
        this._dead[id] = now() + 30;
        return;
      }
      if (wait > 0) await conn.market.sleepUntilServer(due, signal);
      if (!allowed()) return;
      let res = await conn.market.comprar(id, qty, Number(listing.preco), moeda);
      const restam = pyInt(res.restam || 0, 0);
      if (res.status === "indisponivel" && restam >= 1 && restam < qty && allowed()) {
        qty = restam;
        res = await conn.market.comprar(id, qty, Number(listing.preco), moeda);
      }
      status = res.status;
      detail = res.detail || "";
      if (status === "comprado") paid = Number(res.total || qty * listing.preco);
      if (status === "timeout" && res.late instanceof Promise) late = res.late;
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof MarketError) detail = e.message;
      else {
        log.exception("[snipe] falha inesperada", e);
        detail = e instanceof Error ? e.name : String(e);
      }
    } finally {
      this._inflight.delete(id + ":" + acc);
      // Sem resposta no prazo, a compra pode ter acontecido: o orçamento fica reservado até a confirmação
      // atrasada chegar (ou o prazo da órfã acabar), para a regra não gastar além do limite enquanto isso.
      if (!late) this._reserved[key] = Math.max(0, (this._reserved[key] || 0) - cost);
    }
    if (late) void this._settleLate(late, { rid, id, acc, key, cost, spec, label, moeda, nick: conn.acc.nick, qty });
    if (status === "comprado") {
      this.store.addRuleSpent(rid, this._today(), paid, acc);
      this.store.touchRule(rid);
    }
    this._dead[id] =
      now() + (["comprado", "indisponivel"].includes(status) ? 3600 : status === "timeout" ? 20 : 120);
    const currency = tx(moeda === "orb" ? tm.gemas : tm.gold);
    this.store.addMarketLog(
      acc,
      rid,
      status,
      tx(tm.linhaLog, { qty, label: String(label), preco: listing.preco, moeda: currency, id }) +
        (detail && !["comprado", "perdeu_sorteio"].includes(status) ? " — " + detail : ""),
    );
    if (status === "comprado") this._queueWin(rid, id, spec, label, currency, conn.acc.nick, qty, paid);
    else if (["erro", "recusado"].includes(status))
      this.notifier.send(
        tx(tm.erroCompraTitulo, { nick: conn.acc.nick }),
        tx(tm.erroCompra, { qty, label: String(label), id }),
        RED,
        [
          [tx(tm.status), status, true],
          [tx(tm.motivo), detail || tx(tm.recusadoServidor), false],
        ],
      );
  }
  /** Compra que expirou sem resposta: se a confirmação chegar atrasada, conta o gasto e avisa como compra normal. */
  async _settleLate(
    late: Promise<Dict | null>,
    b: { rid: number; id: number; acc: number; key: string; cost: number; spec: Dict; label: unknown; moeda: string; nick: string; qty: number },
  ): Promise<void> {
    let res: Dict | null = null;
    try {
      res = await late;
    } catch {
      res = null;
    } finally {
      this._reserved[b.key] = Math.max(0, (this._reserved[b.key] || 0) - b.cost);
    }
    if (!res || res.status !== "comprado") return;
    const paid = Number(res.total || b.cost);
    this.store.addRuleSpent(b.rid, this._today(), paid, b.acc);
    this.store.touchRule(b.rid);
    this._dead[b.id] = now() + 3600;
    const currency = tx(b.moeda === "orb" ? tm.gemas : tm.gold);
    this.store.addMarketLog(
      b.acc,
      b.rid,
      "comprado",
      tx(tm.linhaLog, { qty: b.qty, label: String(b.label), preco: Math.trunc(paid / Math.max(1, b.qty)), moeda: currency, id: b.id }),
    );
    this._queueWin(b.rid, b.id, b.spec, String(b.label), currency, b.nick, b.qty, paid);
  }
  _queueWin(
    rid: number,
    id: number,
    spec: Dict,
    label: string,
    currency: string,
    nick: string,
    qty: number,
    paid: number,
  ) {
    const key = rid + ":" + id;
    const w = (this._wins[key] ??= {
      label,
      moeda: currency,
      item_id: spec.target === "pokemon" ? null : spec.item_id,
      rows: [],
      timer: callLater(WIN_BATCH_S, () => this._flushWin(key)),
    });
    w.rows.push([nick, qty, paid]);
  }
  _flushWin(key: string | [number, number]) {
    const k = Array.isArray(key) ? key.join(":") : key,
      w = this._wins[k];
    if (!w) return;
    delete this._wins[k];
    w.timer.cancel();
    if (!w.rows.length) return;
    const rows = w.rows as [string, number, number][],
      fields: [string, string, boolean][] = [];
    let title = tx(tm.sniperComprou, { label: String(w.label) });
    if (rows.length === 1) {
      const [nick, qty, paid] = rows[0];
      fields.push(
        [tx(tm.conta), nick, true],
        [tx(tm.quantidade), qty + "×", true],
        [tx(tm.gasto), fmtN(paid) + " " + w.moeda, true],
      );
    } else {
      let qty = 0,
        paid = 0;
      for (const [nick, q, p] of rows) {
        fields.push([nick, `${q}× · ${fmtN(p)} ${w.moeda}`, true]);
        qty += q;
        paid += p;
      }
      fields.push([tx(tm.total), `${qty}× · ${fmtN(paid)} ${w.moeda}`, false]);
      title += tx(tm.nContas, { n: rows.length });
    }
    this.notifier.send(title, "", GREEN, fields, w.item_id ? this.itemInfo(w.item_id).icon : null);
  }
  async collectSales() {
    if (now() - this._collectAt < COLLECT_EVERY_S || !this.pick()) return;
    this._collectAt = now();
    await collect(this, this.store);
  }
  async tick() {
    try {
      await this.collectSales();
    } catch (e) {
      if (e instanceof MarketError) log.debug("coleta de vendas", e);
      else log.exception("coleta de vendas falhou", e);
    }
    await this.snapshotIfDue();
    for (const job of [this.sellAlerts, this.saleAlerts])
      try {
        await job.call(this);
      } catch (e) {
        if (e instanceof MarketError) log.debug("aviso de mercado", e);
        else log.exception("aviso de mercado falhou", e);
      }
    const sniperOn = this.store.getSetting("sniper_enabled") === "1";
    for (const r of this.store.listRules())
      if (r.enabled)
        try {
          await this._evalRule(r, sniperOn);
        } catch (e) {
          if (e instanceof MarketError) log.debug("regra " + r.id, e);
          else log.exception("regra " + r.id, e);
        }
    for (const [id, t] of Object.entries(this._dead)) if (t < now()) delete this._dead[Number(id)];
  }
  async run(signal: AbortSignal = new AbortController().signal) {
    this._group = new TaskGroup();
    const abort = () => this._group.controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    try {
      while (!signal.aborted) {
        try {
          await this.tick();
          this._lastLoopErr = "";
        } catch (e) {
          if (String(e) !== this._lastLoopErr) log.warn("mercado indisponível", e);
          this._lastLoopErr = String(e);
        }
        await sleep(TICK_S, signal);
      }
    } finally {
      signal.removeEventListener("abort", abort);
      await this._group.cancelAll();
      for (const k of Object.keys(this._wins)) this._flushWin(k);
    }
  }
  online(): any {
    return Array.from<any>(this.manager.connections()).filter((c: any) => c.market.online);
  }
  pick(accountId: number | null = null): any {
    
    if (accountId) {
      const c = this.manager.get(accountId);
      return truthy(c !== null && c.market.online) ? c : null;
    }
    const o = this.online();
    return truthy(o) ? o[0] : null;
  }
  _need(accountId: number | null = null): any {
    const c = this.pick(accountId);
    if (c === null) {
      throw new MarketError(
        !truthy(accountId)
          ? tx(tm.nenhumaOnline)
          : tx(tm.escolhidaOffline),
      );
    }
    return c;
  }
  itemInfo(itemId: number): Dict {
    let cat:any, nos:any, rare:any;
    const iid = pyInt(itemId);
    for (const c of this.manager.connections()) {
      for (const it of c.mercadoCfg.catalogo || []) {
        if (truthy(isDict(it) && (it.id ?? null) === iid)) {
          cat = it.categoria || itemMeta(iid)[0];
          nos = (c.itensNossos[iid] ?? null) || {};
          return {
            id: iid,
            name: (PT_NAMES[iid] ?? null) || displayName(it.nome) || itemName(iid),
            category: cat,
            icon: this._icon(iid, c),
            rare: _isRare(cat, !!nos.rare || itemMeta(iid)[1] || isZmoveItem(iid)),
          };
        }
      }
      nos = c.itensNossos[iid] ?? null;
      if (truthy(nos)) {
        cat = nos.category || "special";
        return {
          id: iid,
          name: (PT_NAMES[iid] ?? null) || displayName(nos.name) || itemName(iid),
          category: cat,
          icon: this._abs(nos.icon ?? null),
          rare: _isRare(cat, !!nos.rare || isZmoveItem(iid)),
        };
      }
    }
    [cat, rare] = itemMeta(iid);
    return {
      id: iid,
      name: (PT_NAMES[iid] ?? null) || itemName(iid),
      category: cat,
      icon: this._abs(itemIconPath(iid)),
      rare: _isRare(cat, rare || isZmoveItem(iid)),
    };
  }
  /** nome (minúsculo, em inglês ou português) -> id do item, para achar o ícone de uma linha do histórico. */
  _idsByName(): Record<string,number> {
    let cached:any, ts:any;
    [ts, cached] = this._nameIds;
    if (truthy(cached && now() - ts < 600)) {
      return cached;
    }
    const m: any = {};
    for (const [iid, nm] of Object.entries(ITEM_NAMES) as Array<[string, any]>) {
      m[String(nm).toLowerCase()] = pyInt(iid);
      m[displayName(nm).toLowerCase()] = pyInt(iid);
    }
    for (const [iid, nm] of Object.entries(PT_NAMES) as Array<[string, any]>) {
      m[nm.toLowerCase()] = pyInt(iid);
    }
    for (const c of this.manager.connections()) {
      for (const it of c.mercadoCfg.catalogo || []) {
        if (truthy(isDict(it) && (it.nome ?? null) && (it.id ?? null))) {
          m[String(it.nome).toLowerCase()] = pyInt(it.id);
        }
      }
      for (const [iid, nos] of Object.entries(c.itensNossos) as Array<[string, any]>) {
        if (truthy(nos.name ?? null)) {
          m[String(nos.name).toLowerCase()] = pyInt(iid);
        }
      }
    }
    this._nameIds = [now(), m];
    return m;
  }
  /** Ícone a partir de uma descrição como "13× Cocoon Stone" ou "Common Bicycle #001050". */
  iconByName(desc: string | null): string | null {
    let n = (desc || "").replace(new RegExp("^\\s*[\\d.,]+\\s*[×x]\\s*"), "");
    n = n.replace(new RegExp("\\s*#\\d+\\s*$"), "").trim().toLowerCase();
    const iid = this._idsByName()[n] ?? null;
    return truthy(iid) ? this.itemInfo(iid).icon : null;
  }
  _abs(path: string | null): string | null {
    if (!path) {
      return null;
    }
    return SITE + (truthy(path.startsWith("/")) ? path : `/assets/${path}`);
  }
  _icon(iid: number, conn: AccountConnection): string | null {
    const nos = conn.itensNossos[iid] ?? null;
    return this._abs(((nos || {}).icon ?? null) || itemIconPath(iid));
  }
  async refreshItens(maxAge: number = ITENS_TTL_S, accountId: number | null = null): Promise<Dict> {
    
    return this._ovLock.run(async () => {
      if (truthy(maxAge <= 0 || now() - this._itensAt > maxAge || !truthy(this._itens))) {
        const res = await this._need(accountId).market.itens();
        this._itens = res.resumo || {};
        if (truthy(isDict(res.medias ?? null) && res.medias)) {
          this._medias = res.medias;
          this._mediasAt = now();
        }
        this._itensAt = now();
      }
      return this._itens;
    });
  }
  async refreshMedias(accountId: number | null = null): Promise<Dict> {
    
    return this._ovLock.run(async () => {
      if (truthy(now() - this._mediasAt > MEDIAS_TTL_S || !truthy(this._medias))) {
        const res = await this._need(accountId).market.medias();
        this._medias = res.medias || {};
        this._mediasDias = res.dias || 7;
        this._mediasAt = now();
      }
      return this._medias;
    });
  }
  avgFor(itemId: number, moeda: string): number | null {
    const m = (((this._medias[String(itemId)] ?? null) || {})[moeda] ?? null) || {};
    const v = m.media ?? null;
    return truthy(isNum(v) && v > 0) ? Number(v) : null;
  }
  /** Todos os itens do mercado: menores preços, oferta, média de 7 dias, selo barato/caro e favoritos. */
  async overview(force: boolean = false): Promise<Dict> {
    let a:any, iid:any, p:any;
    await this.refreshItens(truthy(force) ? 0 : OVERVIEW_TTL_S);
    try {
      await this.refreshMedias();
    } catch { /* A sessão pode ter sido fechada durante o envio. */ }
    const favs = new Set<any>(this.store.marketFavs());
    const items: any = [];
    for (const [sid, r] of Object.entries(this._itens) as Array<[string, any]>) {
      try {
        iid = pyInt(sid);
      } catch (err) {
        continue;
      }
      const info = this.itemInfo(Number(iid));
      const row:Dict = {
        ...info,
        ads: r.anuncios ?? 0,
        units: r.unidades ?? 0,
        minGold: r.minGold ?? null,
        minOrb: r.minOrb ?? null,
        fav: contains(favs, iid),
      };
      for (const [moeda, key] of [
        ["gold", "Gold"],
        ["orb", "Orb"],
      ]) {
        const m = (((this._medias[String(iid)] ?? null) || {})[moeda] ?? null) || {};
        row[`avg${key}`] = m.media ?? null;
        row[`sold${key}`] = m.unidades ?? null;
        [p, a] = [row[`min${key}`] ?? null, m.media ?? null];
        row[`deal${key}`] = truthy(!truthy(p) || !truthy(a) || p < a * 0.1)
          ? null
          : p <= a * 0.85
            ? "barato"
            : p >= a * 1.15
              ? "caro"
              : "justo";
      }
      items.push(row);
    }
    return {
      ts: pyInt(now() * 1000),
      days: this._mediasDias,
      items: items,
      online: Array.from<any>(this.online()).map((c: any) => c.acc.index),
    };
  }
  async itemListings(itemId: number, moeda: string, accountId: number | null = null): Promise<Dict> {
    const c = this._need(accountId);
    const res = await c.market.item(itemId, moeda);
    return {
      itemId: itemId,
      moeda: moeda,
      item: this.itemInfo(itemId),
      now: c.market.serverNowMs(),
      listings: res.linhas || [],
      avg: this.avgFor(itemId, moeda),
    };
  }
  async vitrine(params: Dict, accountId: number | null = null): Promise<Dict> {
    const c = this._need(accountId);
    const res = await c.market.listar({
      ...params, soShiny: params.soShiny ?? params.so_shiny, soP5: params.soP5 ?? params.so_p5,
      ivMin: params.ivMin ?? params.iv_min, nivelMin: params.nivelMin ?? params.nivel_min,
    });
    return {
      now: c.market.serverNowMs(),
      total: res.total ?? null,
      page: res.pagina ?? 0,
      perPage: res.porPagina ?? null,
      listings: res.linhas || [],
    };
  }
  async history(modo: string, pagina: number, filtros: Dict, accountId: number | null = null): Promise<Dict> {
    const c = this._need(accountId);
    const res = await c.market.historico(modo, pagina, filtros);
    return {
      mode: modo,
      page: res.pagina ?? pagina,
      total: res.total ?? null,
      rows: res.linhas || [],
      hasMore: res.temMais ?? null,
    };
  }
  async mine(accountId: number | null = null): Promise<Dict> {
    const c = this._need(accountId);
    const res = await c.market.meus();
    return { account: c.acc.index, now: c.market.serverNowMs(), listings: res.linhas || [] };
  }
  /** Carteira de Gemas (SOMENTE LEITURA): saldo, preços, saques e extrato. Sem endereço de depósito. */
  async wallet(accountId: number | null = null): Promise<Dict> {
    const c = this._need(accountId);
    const o = await c.market.orbsPainel();
    const saques = Array.from<any>(o.saques || [])
      .filter((s: any) => isDict(s))
      .map((s: any) =>
        Object.fromEntries(
          Array.from<any>([
            "orbs",
            "usdt",
            "status",
            "recusado",
            "motivoRecusa",
            "tentadoEm",
            "criadoEm",
          ]).map((k: any) => [k, s[k] ?? null]),
        ),
      );
    const extrato = Array.from<any>((o.extrato || []).slice(0, 80))
      .filter((e: any) => isDict(e))
      .map((e: any) =>
        Object.fromEntries(
          Array.from<any>(["motivo", "delta", "saldo", "em", "ts"]).map((k: any) => [k, e[k] ?? null]),
        ),
      );
    const precos = o.precos || {};
    return {
      account: c.acc.index,
      nick: c.acc.nick,
      balance: o.saldo ?? null,
      prices: Object.fromEntries(
        Array.from<any>(["compra", "saque", "minimo"]).map((k: any) => [k, precos[k] ?? null]),
      ),
      withdrawals: saques,
      ledger: extrato,
      withdrawLocked: o.saqueTravado ?? null,
    };
  }
  /** Preço médio de venda por dia de um item (vendas do servidor inteiro), para o gráfico. */
  async salesSeries(itemId: number, moeda: string, pages: number = 4, accountId: number | null = null): Promise<Dict[]> {
    let bruto:any, ms:any, q:any;
    const c = this._need(accountId);
    const days: any = {};
    for (const p of range(Math.max(1, Math.min(pages, 8)))) {
      const res = await c.market.historico("global", p, { tipo: "item", itemId: pyInt(itemId), moeda: moeda });
      const rows = res.linhas || [];
      for (const r of rows) {
        if (!isDict(r)) continue;
        try {
          [ms, bruto, q] = [pyInt(r.em), pyFloat(r.bruto), pyInt(r.qtd || 1)];
        } catch (err) {
          continue;
        }
        // Dia do jogo (Brasília), como as outras estatísticas do mercado e o menor preço do gráfico na interface.
        const day = gameDayKey(ms / 1000);
        (days[day] ??= []).push([bruto / Math.max(q, 1), q]);
      }
      if (!truthy(rows)) {
        break;
      }
    }
    const out: any = [];
    for (const day of sorted(Object.keys(days), (x: any) => x, false)) {
      const vals = days[day];
      const units = Array.from<any>(vals)
        .map(([_, q]: any) => q)
        .reduce((a: number, b: number) => a + b, 0);
      out.push({
        day: day,
        avg: pyRound(
          Array.from<any>(vals)
            .map(([p, q]: any) => p * q)
            .reduce((a: number, b: number) => a + b, 0) / Math.max(units, 1),
          2,
        ),
        units: units,
        sales: size(vals),
      });
    }
    return out;
  }
  /** US$ por Gema no saque (do painel de Gemas do jogo), em cache por 30 min. */
  async usdPerGem(): Promise<number | null> {
    let ts:any, val:any;
    [ts, val] = this._usdPerGem;
    if (truthy(now() - ts < 1800 && val)) {
      return val;
    }
    try {
      const w = await this.wallet();
      val = Number(((w.prices || {}).saque ?? null) || 0) || null;
    } catch (err) {
      val = val || null;
    }
    this._usdPerGem = [now(), val];
    return val;
  }
  /** Mediana das vendas recentes (em Gemas) de um Pokémon shiny dessa espécie. */
  async _shinyPrice(name: string): Promise<number | null> {
    
    const hit = this._shinyCache[name] ?? null;
    if (truthy(hit && now() - hit[0] < this.SHINY_TTL_S)) {
      return hit[1];
    }
    let val = null;
    try {
      const res = await this._need().market.historico("global", 0, {
        tipo: "pokemon",
        moeda: "orb",
        busca: name,
        soShiny: 1,
      });
      const prices = sorted(
        Array.from<any>(res.linhas || [])
          .filter((r: any) => isDict(r) && isNum(r.bruto ?? null) && contains([null, "orb"], r.moeda ?? null))
          .map((r: any) => Number(r.bruto)),
        (x: any) => x,
        false,
      );
      if (truthy(prices)) {
        val = prices[Math.floor(size(prices) / 2)];
      }
    } catch (err) {
      return null;
    }
    this._shinyCache[name] = [now(), val];
    return val;
  }
  /** Preço estimado (em Gemas) dos itens e dos Pokémon shiny das contas, e quanto vale 1 Gema em US$.
   * Item = média de venda dos últimos 7 dias em Gemas. Shiny = mediana das últimas vendas da espécie. */
  async valuation(): Promise<Dict> {
    
    await this.refreshItens(120);
    await this.refreshMedias();
    const items: any = {};
    for (const [sid, m] of Object.entries(this._medias) as Array<[string, any]>) {
      const o = ((m || {}).orb ?? null) || {};
      const avg = o.media ?? null;
      if (truthy(isNum(avg) && avg > 0)) {
        items[sid] = { gems: Number(avg), sold: o.unidades ?? null };
      }
    }
    const shinies: any = [];
    const names: any = [];
    for (const c of this.manager.connections()) {
      for (const p of c.inventory.pokemons()) {
        if (truthy(p.shiny ?? null)) {
          shinies.push({ account: c.acc.index, id: p.id ?? null, name: p.nome || "?" });
          if (truthy((p.nome ?? null) && !contains(names, p.nome))) {
            names.push(p.nome);
          }
        }
      }
    }
    const todo = Array.from<any>(names).filter(
      (n: any) => !truthy(contains(this._shinyCache, n) && now() - this._shinyCache[n][0] < this.SHINY_TTL_S),
    );
    for (const n of todo.slice(0, this.SHINY_PER_CALL)) {
      await this._shinyPrice(n);
    }
    const pending = Math.max(0, size(todo) - this.SHINY_PER_CALL);
    for (const s of shinies) {
      s.gems = ((this._shinyCache[s.name] ?? null) || [0, null])[1];
    }
    return {
      usdPerGem: await this.usdPerGem(),
      days: this._mediasDias,
      items: items,
      shinies: shinies,
      pending: pending,
    };
  }
  async snapshotIfDue(): Promise<void> {
    if (now() * 1000 - this.store.lastPriceSnapshotTs() < SNAPSHOT_EVERY_S * 1000) {
      return;
    }
    if (this.pick() === null) {
      return;
    }
    const itens = await this.refreshItens(0);
    const rows: any = [];
    for (const [sid, r] of Object.entries(itens) as Array<[string, any]>) {
      try {
        rows.push([
          pyInt(sid),
          r.minGold ?? null,
          r.minOrb ?? null,
          pyInt(r.anuncios || 0),
          pyInt(r.unidades || 0),
        ]);
      } catch (err) {
        continue;
      }
    }
    if (truthy(rows)) {
      this.store.addPriceSnapshot(pyInt(now() * 1000), rows);
    }
  }
  describe(spec: Dict): string {
    
    if ((spec.target ?? null) === "pokemon") {
      const partes:any[] = [spec.busca || tx(tm.qualquerPokemon)];
      if (truthy(spec.so_shiny ?? null)) {
        partes.push("shiny");
      }
      if (truthy(spec.so_p5 ?? null)) {
        partes.push("P5");
      }
      return partes.join(" ");
    }
    return spec.name || this.itemInfo(pyInt(spec.item_id || 0)).name;
  }
  async _listingsFor(spec: Dict, conn: AccountConnection): Promise<Dict[]> {
    let res:any;
    const moeda = spec.moeda ?? "gold";
    if ((spec.target ?? null) === "pokemon") {
      res = await conn.market.listar({
        tipo: "pokemon",
        moeda: moeda,
        ordem: "baratos",
        busca: spec.busca || "",
        elemento: spec.elemento || "",
        soShiny: truthy(spec.so_shiny ?? null),
        soP5: truthy(spec.so_p5 ?? null),
        ivMin: spec.iv_min || "",
        nivelMin: spec.nivel_min || "",
      });
      return res.linhas || [];
    }
    const itemId = pyInt(spec.item_id);
    const resumo = await this.refreshItens(Math.max(MIN_POLL_S - 1, ITENS_TTL_S / 2), conn.acc.index);
    const r = (resumo[String(itemId)] ?? null) || {};
    const floor = r[moeda === "orb" ? "minOrb" : "minGold"] ?? null;
    if (!truthy(floor)) {
      return [];
    }
    const thr = threshold(spec, this.avgFor(itemId, moeda));
    if (truthy(thr <= 0 || floor > thr)) {
      return [];
    }
    res = await conn.market.item(itemId, moeda);
    return res.linhas || [];
  }
  async _evalRule(rule: Dict, sniperOn: boolean): Promise<void> {
    let conns:any, rid:any, spec:any;
    [spec, rid] = [rule.spec, rule.id];
    const kind = rule.kind;
    const poll =
      kind === "snipe"
        ? Math.max(MIN_POLL_S, pyInt(spec.poll_s || DEFAULT_POLL_S))
        : ALERT_MIN_CHECK_S;
    const clock = now();
    if (clock - (this._lastCheck[rid] ?? 0) < poll) {
      return;
    }
    this._lastCheck[rid] = clock;
    if (truthy(kind === "snipe" && !truthy(sniperOn))) {
      return;
    }
    if (kind === "snipe") {
      conns = ruleAccountIds(spec)
        .map((i) => this.pick(i))
        .filter((c) => c && !c.automationPaused);
    } else {
      conns = Array.from<any>([this.pick()]).filter((c: any) => c !== null);
    }
    if (!truthy(conns)) {
      return;
    }
    const conn = conns[0];
    const moeda = spec.moeda ?? "gold";
    if (truthy((spec.target ?? null) !== "pokemon" && (spec.below_avg_pct ?? null))) {
      await this.refreshMedias();
    }
    const avg =
      (spec.target ?? null) !== "pokemon" ? this.avgFor(pyInt(spec.item_id || 0), moeda) : null;
    const thr = threshold(spec, avg);
    if (thr <= 0) {
      return;
    }
    const lines = await this._listingsFor(spec, conn);
    if (kind === "alert") {
      const cands = pickCandidates(lines, thr, conn.acc.nick, this._dead);
      if (truthy(cands)) {
        this._alert(rule, conn, cands, thr);
      }
      return;
    }
    for (const c of conns) {
      for (const a of pickCandidates(lines, thr, c.acc.nick, this._dead).slice(0, 3)) {
        this._maybeSnipe(rule, c, a);
      }
    }
  }
  _alert(rule: Dict, conn: AccountConnection, cands: Dict[], thr: number): void {
    const seen = (this._notified[rule.id] ??= new Set<any>());
    const freshRows = Array.from<any>(cands).filter((a: any) => !contains(seen, pyInt(a.id)));
    if (!truthy(freshRows)) {
      return;
    }
    for (const a of freshRows) {
      seen.add(pyInt(a.id));
    }
    if (size(seen) > 500) {
      seen.clear();
    }
    const spec = rule.spec;
    const moeda = tx((spec.moeda ?? null) === "orb" ? tm.gemas : tm.gold);
    const linhas = Array.from<any>(freshRows.slice(0, 5)).map((a: any) =>
      tx(tm.alertaLinha, { qtd: pyInt(a.qtd || 1), preco: fmtThousands(pyInt(a.preco)), moeda, vendedor: String(a.vendedor ?? "?") }).replaceAll(
        ",",
        ".",
      ),
    );
    this.store.touchRule(rule.id);
    this.notifier.send(tx(tm.alertaTitulo, { desc: this.describe(spec) }), linhas.join("\n"), BLUE, [
      [tx(tm.contaConsulta), conn.acc.nick, true],
      [tx(tm.tetoRegra), `${fmtThousands(thr)} ${moeda}`.replaceAll(",", "."), true],
    ]);
  }
  /** item raro -> [(nick, quantidade)] nas contas (só raros têm aviso de venda). */
  _ownedItems(): Record<number,[string,number][]> {
    const out: any = {};
    for (const c of this.manager.connections()) {
      for (const row of itemRows(c)) {
        if (truthy(row.rare && row.qty > 0)) {
          (out[row.id] ??= []).push([c.acc.nick, row.qty]);
        }
      }
    }
    return out;
  }
  /** Avisa no Discord quando um item que tenho está bem acima da média de 7 dias (hora de vender). */
  async sellAlerts(): Promise<void> {
    let avg:any, floor:any;
    if (truthy(!truthy(this.notifier.enabled) || this.store.getSetting("alert_sell") !== "1")) {
      return;
    }
    const clock = now();
    if (truthy(clock - this._sellAt < SELL_CHECK_S || this.pick() === null)) {
      return;
    }
    this._sellAt = clock;
    const owned = this._ownedItems();
    if (!truthy(owned)) {
      return;
    }
    const pct = Math.max(5, pyInt(this.store.getSetting("alert_sell_pct") || 30)) / 100;
    const itens = await this.refreshItens(SELL_CHECK_S / 2);
    await this.refreshMedias();
    for (const [iid, holders] of Object.entries(owned) as Array<[string, any]>) {
      const r = itens[String(iid)] ?? null;
      if (!truthy(r)) {
        continue;
      }
      const info = this.itemInfo(Number(iid));
      const total = Array.from<any>(holders)
        .map(([_, q]: any) => q)
        .reduce((a: number, b: number) => a + b, 0);
      for (const [moeda, key, nome] of [["orb", "minOrb", tx(tm.gemas)]]) {
        const m = (((this._medias[String(iid)] ?? null) || {})[moeda] ?? null) || {};
        [floor, avg] = [r[key] ?? null, m.media ?? null];
        const prem = sellPremium(floor, avg, m.unidades ?? null, pct);
        if (prem === null) {
          continue;
        }
        const prev = this._sellAlerted[[iid, moeda].join(":")] ?? null;
        if (truthy(prev && clock - prev[0] < SELL_COOLDOWN_S && prem < prev[1] + SELL_RISE)) {
          continue;
        }
        this._sellAlerted[[iid, moeda].join(":")] = [clock, prem];
        const quem = Array.from<any>(sorted(holders, (h: any) => -h[1], false).slice(0, 4))
          .map(([n, q]: any) => `${n}: ${q}`)
          .join(" · ");
        this.notifier.send(
          tx(tm.otimoVender, { name: String(info.name) }),
          tx(tm.otimoVenderDesc, { floor: fmtThousands(pyInt(floor)), moeda: nome, pct: pyRound(prem * 100), avg: fmtThousands(pyInt(avg)) }).replaceAll(
            ",",
            ".",
          ),
          GREEN,
          [
            [tx(tm.voceTem), tx(tm.unidades, { n: fmtThousands(total) }).replaceAll(",", "."), true],
            [
              tx(tm.valorMenorPreco),
              `${fmtThousands(pyInt(floor * total))} ${nome}`.replaceAll(",", "."),
              true,
            ],
            [tx(tm.contas), quem, false],
          ],
          info.icon ?? null,
        );
        log.info("[mercado] ótimo para vender %s (%s): +%.0f%%", info.name, moeda, prem * 100);
      }
    }
  }
  /** Avisa no Discord quando um anúncio de uma das contas é vendido (lê o extrato de vendas da conta). */
  async saleAlerts(): Promise<void> {
    let res:any;
    if (truthy(!truthy(this.notifier.enabled) || this.store.getSetting("alert_sold") !== "1")) {
      return;
    }
    const clock = now();
    if (clock - this._saleAt < SALE_CHECK_S) {
      return;
    }
    this._saleAt = clock;
    for (const c of this.online()) {
      const key = `sale_seen_${c.acc.index}`;
      const seen = pyInt(this.store.getSetting(key) || 0);
      try {
        res = await c.market.historico("vendas", 0, {});
      } catch (err) {
        continue;
      }
      const rows:any[] = [];
      for (const r of res.linhas || []) {
        try {
          if (truthy(isDict(r) && contains([null, "item", "pokemon"], r.tipo ?? null))) {
            rows.push([pyInt(r.em), r]);
          }
        } catch (err) {
          continue;
        }
      }
      rows.splice(0, rows.length, ...sorted(rows, (x: any) => x[0], false));
      if (!truthy(seen)) {
        this.store.setSetting(key, String(truthy(rows) ? rows.at(-1)[0] : pyInt(clock * 1000)));
        continue;
      }
      const freshRows = Array.from<any>(rows)
        .filter(([em, r]: any) => em > seen)
        .map(([em, r]: any) => r);
      if (!truthy(freshRows)) {
        continue;
      }
      this.store.setSetting(key, String(Math.max(...Array.from<any>(rows).map(([em, _]: any) => em))));
      for (const r of freshRows.slice(0, 5)) {
        const moeda = tx((r.moeda ?? null) === "orb" ? tm.gemas : tm.gold);
        const bruto = r.bruto ?? null;
        const campos:any[] = [[tx(tm.conta), c.acc.nick, true]];
        if (truthy(r.comprador ?? null)) {
          campos.push([tx(tm.comprador), String(r.comprador), true]);
        }
        if (isNum(r.liquido ?? null)) {
          campos.push([
            tx(tm.voceRecebeu),
            `${fmtThousands(pyInt(r.liquido))} ${moeda}`.replaceAll(",", "."),
            true,
          ]);
        }
        const preco = isNum(bruto) ? `${fmtThousands(pyInt(bruto))} ${moeda}`.replaceAll(",", ".") : "?";
        let icon = null;
        if ((r.tipo ?? null) !== "pokemon") {
          icon = truthy(r.itemId ?? null)
            ? this.itemInfo(pyInt(r.itemId)).icon
            : this.iconByName(r.descricao ?? null);
        }
        this.notifier.send(
          tx(tm.vendido, { desc: String(r.descricao || tx(tm.anuncio)) }),
          tx(tm.por, { preco }),
          GOLD,
          campos,
          icon,
        );
        this.store.addMarketLog(c.acc.index, null, "vendido", tx(tm.vendidoLog, { desc: String(r.descricao ?? null), preco }));
      }
      if (size(freshRows) > 5) {
        this.notifier.send(
          tx(tm.maisVendas, { n: size(freshRows) - 5, nick: c.acc.nick }),
          tx(tm.vejaVendas),
          GOLD,
        );
      }
    }
  }
}
