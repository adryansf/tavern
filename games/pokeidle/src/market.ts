/**
 * Cliente do Mercado da Comunidade (por conta): consultas, histórico, carteira de Gemas
 * (somente leitura) e compra de um anúncio.
 *
 * O app NUNCA envia `orbs.sacar` nem `banco.coins`: saque de Gemas fica de fora de propósito
 * (dinheiro real, sem estorno), e os Termos de Uso do jogo só permitem transações entre contas da
 * mesma pessoa dentro do Mercado da Comunidade — o envio de coins pelo Banco não existe aqui.
 */
import {
  createLogger,
  isDict,
  isNum,
  monotonic,
  msgs,
  Mutex,
  now,
  pyInt,
  sleep,
  TimeoutError,
  tx,
  withTimeout,
  type Dict,
  type FrameSink,
} from "@tavern/core";

const log = createLogger("market");

const tm = msgs({
  conexaoReiniciada: { pt: "conexão reiniciada", en: "connection restarted", es: "conexión reiniciada" },
  erro: { pt: "erro", en: "error", es: "error" },
  perdeuSorteio: { pt: "perdeu o sorteio", en: "lost the draw", es: "perdió el sorteo" },
  jaVendido: { pt: "o anúncio já foi vendido", en: "the listing was already sold", es: "el anuncio ya se vendió" },
  contaOffline: { pt: "conta offline", en: "account offline", es: "cuenta desconectada" },
  semTempo: { pt: "o servidor não respondeu a tempo", en: "the server didn't respond in time", es: "el servidor no respondió a tiempo" },
  historicoDesconhecido: { pt: "histórico desconhecido: '{modo}'", en: "unknown history: '{modo}'", es: "historial desconocido: '{modo}'" },
  positivos: {
    pt: "quantidade e preço precisam ser positivos",
    en: "quantity and price must be positive",
    es: "la cantidad y el precio deben ser positivos",
  },
  semResposta: { pt: "sem resposta do servidor", en: "no response from the server", es: "sin respuesta del servidor" },
  moedaInvalida: { pt: "moeda inválida: '{moeda}'", en: "invalid currency: '{moeda}'", es: "moneda no válida: '{moeda}'" },
});

export const REQUEST_TIMEOUT_S = 12;
export const BUY_TIMEOUT_S = 20;
/** Compra sem resposta no prazo: por quanto tempo um "comprado" atrasado ainda é atribuído a ela (só por total exato). */
export const ORPHAN_TTL_S = 300;
/**
 * Prefixos das recusas que podem ser de uma compra. Um `erro` de outra tela (chat, hunt, prey...) que chega no
 * mesmo instante não pode virar "compra recusada" (o servidor pode concluir a compra depois).
 */
export const BUY_REFUSAL_PREFIXES = ["market.", "mkt", "cm.", "orbs."] as const;
export const MIN_GAP_S = 0.5; // espaço mínimo entre dois pedidos da mesma conta (a compra é exceção)
export const CLOCK_WINDOW_S = 300; // amostras do relógio do servidor que valem para estimar a diferença
export const FIRE_MARGIN_S = 0.02; // a compra sai 20 ms depois da liberação, nunca antes
export const VALID_MOEDAS = ["gold", "orb"] as const;

/** Falha de uma consulta ao mercado (conta offline, tempo esgotado...). */
export class MarketError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MarketError";
  }
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
  done: boolean;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const d: Deferred<T> = {
    promise: null as unknown as Promise<T>,
    done: false,
    resolve: (v: T) => {
      if (d.done) return;
      d.done = true;
      resolve(v);
    },
    reject: (e: unknown) => {
      if (d.done) return;
      d.done = true;
      reject(e);
    },
  };
  d.promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  d.promise.catch(() => {});
  return d;
}

export function _matchAba(aba: string, extra: Dict = {}): (msg: Dict) => boolean {
  const entries = Object.entries(extra);
  return function match(msg: Dict): boolean {
    if (msg.t !== "market" || msg.aba !== aba) return false;
    return entries.every(([k, v]) => msg[k] === v);
  };
}

/**
 * Uma compra no ar. A resposta do jogo não traz o ID do anúncio, então várias compras da mesma conta
 * são casadas pela ordem de envio (e pelo total, quando o jogo informa).
 */
class _Buy {
  listingId: number;
  qty: number;
  price: number;
  fut: Deferred<Dict>;
  state: "enviada" | "sorteio" = "enviada"; // -> "sorteio" quando o jogo confirma que entrou no sorteio

  constructor(listingId: number, qty: number, price: number, fut: Deferred<Dict>) {
    this.listingId = listingId;
    this.qty = qty;
    this.price = price;
    this.fut = fut;
  }
}

/** Faixas (mín./máx.) que a vitrine de Pokémon do jogo aceita em `market.listar` (mesmos nomes do cliente). */
export const FAIXAS_LISTAR = [
  "nivelMin", "nivelMax", "potenciaMin", "potenciaMax", "qualidadeMin", "qualidadeMax", "notaMin", "notaMax",
  "precoMin", "precoMax", "ivHpMin", "ivHpMax", "ivAtkMin", "ivAtkMax", "ivDefMin", "ivDefMax",
  "ivSpAtkMin", "ivSpAtkMax", "ivSpDefMin", "ivSpDefMax", "ivSpdMin", "ivSpdMax",
] as const;
export type FaixaListar = (typeof FAIXAS_LISTAR)[number];
/** Critérios de ordenação extra do jogo (até 6, na ordem de prioridade). */
export const CRITERIOS_LISTAR = ["nota", "iv", "qualidade", "potencia", "nivel", "refino", "ivHp", "ivAtk", "ivDef", "ivSpAtk", "ivSpDef", "ivSpd"] as const;
export const MAX_CRITERIOS = 6;

export type ListarOptions = {
  tipo?: string;
  moeda?: string;
  ordem?: string;
  busca?: string;
  /** legado: um tipo só (vira `elementos: [elemento]`) */
  elemento?: string;
  elementos?: string[];
  /** true = o Pokémon precisa ter TODOS os tipos marcados; false = qualquer um deles */
  tiposUnidos?: boolean;
  criterios?: string[];
  categoria?: string;
  pagina?: number;
  soShiny?: boolean;
  soP5?: boolean;
  soMega?: boolean;
  soLendario?: boolean;
  soTmElemental?: boolean;
  soTmAoe?: boolean;
  semOutland?: boolean;
  especieId?: number;
  /** IV total mínimo em % */
  ivMin?: number | string;
} & Partial<Record<FaixaListar, number | string | null>>;

const _faixa = (v: unknown): number | string => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? "" : Number(v));

/** O quadro `market.listar` igual ao que o cliente do jogo manda (filtros de Pokémon só valem com tipo "pokemon"). */
export function listarFrame(opts: ListarOptions = {}): Dict {
  const tipo = opts.tipo === "item" ? "item" : "pokemon";
  const pk = tipo === "pokemon";
  const ordemRaw = opts.ordem ?? "baratos";
  const ordem = ordemRaw === "recentes" || ordemRaw === "baratos" || ordemRaw === "caros" ? ordemRaw : "baratos";
  const elementos = [...new Set([...(opts.elementos ?? []), ...(opts.elemento ? [opts.elemento] : [])]
    .map((e) => String(e).trim().toUpperCase()).filter(Boolean))];
  const criterios = [...new Set((opts.criterios ?? []).filter((c) => (CRITERIOS_LISTAR as readonly string[]).includes(c)))].slice(0, MAX_CRITERIOS);
  const frame: Dict = {
    t: "market.listar",
    tipo,
    moeda: _moeda(opts.moeda ?? "gold"),
    busca: opts.busca ?? "",
    ordem,
    criterios: pk ? criterios : [],
    elementos: pk ? elementos : [],
    elemento: pk ? (elementos[0] ?? "") : "", // versões antigas do servidor liam um tipo só
    tiposUnidos: pk && opts.tiposUnidos !== false,
    categoria: pk ? "" : (opts.categoria ?? ""),
    soShiny: pk && Boolean(opts.soShiny ?? false),
    soP5: pk && Boolean(opts.soP5 ?? false),
    soMega: pk && Boolean(opts.soMega ?? false),
    soLendario: pk && Boolean(opts.soLendario ?? false),
    soTmElemental: pk && Boolean(opts.soTmElemental ?? false),
    soTmAoe: pk && Boolean(opts.soTmAoe ?? false),
    semOutland: pk && Boolean(opts.semOutland ?? false),
    ivMin: pk ? _faixa(opts.ivMin) : "",
  };
  for (const c of FAIXAS_LISTAR) frame[c] = pk ? _faixa(opts[c]) : "";
  frame.pagina = Math.max(0, pyInt(opts.pagina ?? 0));
  frame.especieId = pk ? Math.max(0, pyInt(opts.especieId ?? 0)) : 0;
  return frame;
}

export class MarketClient {
  static readonly HISTORICOS: Record<string, [string, string]> = {
    global: ["market.historicoGlobal", "historicoGlobal"],
    vendas: ["market.historico", "historico"],
    compras: ["market.historicoCompras", "historicoCompras"],
  };
  HISTORICOS = MarketClient.HISTORICOS;

  accountName: string;
  estado: Dict;
  _ws: FrameSink | null = null;
  _lock = new Mutex(); // um pedido de consulta por vez
  _waiter: [(msg: Dict) => boolean, Deferred<Dict>] | null = null;
  _buys: _Buy[] = []; // compras no ar (podem ser várias ao mesmo tempo)
  /** Compras que expiraram sem resposta: um "comprado" atrasado com o total exato ainda é delas (ver ORPHAN_TTL_S). */
  _orphans: Array<{ buy: _Buy; until: number; late: Deferred<Dict | null> }> = [];
  _lastSent = 0.0;
  _seq = 0;
  _fixedOffset = 0; // usado enquanto não há amostra (e nos testes)
  _clock: Array<[number, number]> = []; // (quando, servidorAgora - relógio local), maxlen 400
  events: Array<(ev: Dict) => void> = []; // callbacks(ev) para eventos de mercado (marketVendido etc.)

  constructor(accountName: string, estado: Dict) {
    this.accountName = accountName;
    this.estado = estado;
  }

  // ------------------------------------------------------------ ciclo
  bind(ws: FrameSink): void {
    this._ws = ws;
    this._cancel(new MarketError(tx(tm.conexaoReiniciada)));
  }

  unbind(): void {
    this._ws = null;
    this._cancel(new MarketError(tx(tm.contaOffline)));
  }

  _cancel(exc: Error): void {
    if (this._waiter !== null && !this._waiter[1].done) {
      this._waiter[1].reject(exc);
    }
    for (const b of this._buys) {
      if (!b.fut.done) {
        b.fut.reject(exc);
      }
    }
    this._waiter = null;
    this._buys = [];
    for (const o of this._orphans) if (!o.late.done) o.late.resolve(null);
    this._orphans = [];
  }

  /** Órfãs ainda dentro do prazo (as vencidas são encerradas sem resultado). */
  _liveOrphans(): Array<{ buy: _Buy; until: number; late: Deferred<Dict | null> }> {
    const t = monotonic();
    this._orphans = this._orphans.filter((o) => {
      if (o.late.done) return false;
      if (o.until > t) return true;
      o.late.resolve(null);
      return false;
    });
    return this._orphans;
  }

  get online(): boolean {
    return this._ws !== null;
  }

  // ------------------------------------------------------------ relógio do servidor
  /**
   * Diferença (servidor - relógio local) em ms. Cada amostra chega atrasada pela rede, o que só a
   * deixa MENOR que a verdadeira: a maior das últimas amostras é a menos atrasada, a mais fiel.
   */
  get clockOffsetMs(): number {
    const cut = monotonic() - CLOCK_WINDOW_S;
    let found = false;
    let best = -Infinity;
    for (const [t, o] of this._clock) {
      if (t >= cut) {
        if (!found || o > best) {
          best = o;
          found = true;
        }
      }
    }
    return found ? best : this._fixedOffset;
  }

  set clockOffsetMs(value: number) {
    this._clock.length = 0;
    this._fixedOffset = pyInt(value);
  }

  noteServerTime(agoraMs: number): void {
    this._clock.push([monotonic(), Math.trunc(agoraMs) - Math.trunc(now() * 1000)]);
    if (this._clock.length > 400) {
      this._clock.shift();
    }
  }

  serverNowMs(): number {
    return Math.trunc(now() * 1000) + this.clockOffsetMs;
  }

  /**
   * Espera até o relógio do servidor passar de `targetMs` (+ margem). Reavalia o relógio a cada
   * passo, então uma amostra ruim no começo de uma espera longa não desloca o disparo.
   */
  async sleepUntilServer(targetMs: number, signal?: AbortSignal): Promise<void> {
    const goal = Number(targetMs) + FIRE_MARGIN_S * 1000;
    while (!signal?.aborted) {
      const remaining = (goal - this.serverNowMs()) / 1000;
      if (remaining <= 0) return;
      await sleep(remaining > 0.6 ? Math.min(remaining - 0.3, 5.0) : remaining, signal);
    }
  }

  // ------------------------------------------------------------ frames
  _pending(): _Buy[] {
    return this._buys.filter((b) => !b.fut.done);
  }

  /** Diagnóstico: o que o servidor mandou enquanto uma compra estava no ar. */
  _trace(what: string, data: unknown): void {
    const pend = this._pending();
    if (pend.length > 0) {
      const ids = pend.map((b) => `#${b.listingId}`).join(",");
      log.info(`[${this.accountName}] compras no ar ${ids}: ${what} ${JSON.stringify(data).slice(0, 300)}`);
    }
  }

  handleFrame(msg: Dict): void {
    const t = msg.t;
    if (t === "erro") {
      const rest: Dict = {};
      for (const [k, v] of Object.entries(msg)) {
        if (k !== "estado") rest[k] = v;
      }
      this._trace("frame", rest);
    }
    if (t === "estado") {
      const agora = msg.estado?.servidorAgora;
      if (isNum(agora)) {
        this.noteServerTime(agora);
      }
      return;
    }
    if (t === "market" || t === "orbs") {
      const w = this._waiter;
      if (w !== null && !w[1].done && w[0](msg)) {
        w[1].resolve(msg);
      }
      return;
    }
    if (t === "erro") {
      const chave = String(msg.chave || "");
      if (BUY_REFUSAL_PREFIXES.some((p) => chave.startsWith(p))) {
        this._settle(this._oldest("enviada"), { status: "recusado", detail: chave || tx(tm.erro) });
      }
      return;
    }
    if (t !== "batalha") return;
    for (const ev of msg.ev ?? []) {
      if (!isDict(ev)) continue;
      this._handleEvent(ev);
    }
  }

  /** A compra mais antiga num dos estados (null se nenhuma está num deles). */
  _oldest(...states: string[]): _Buy | null {
    const pend = this._pending();
    for (const st of states) {
      for (const b of pend) {
        if (b.state === st) return b;
      }
    }
    return null;
  }

  static _settle(b: _Buy | null, result: Dict): void {
    if (b !== null && !b.fut.done) {
      b.fut.resolve(result);
    }
  }

  _settle(b: _Buy | null, result: Dict): void {
    MarketClient._settle(b, result);
  }

  /**
   * De qual compra é este 'comprado'? Pelo total (quantidade × preço), primeiro entre as que estão no ar, depois
   * entre as que expiraram (órfãs). Sem total exato, pela ordem, mas só se não houver órfã que possa ser a dona.
   */
  _matchPaid(ev: Dict): { buy: _Buy; orphan: boolean } | null {
    const total = ev.total;
    const qm = /^\s*(\d+)\s*×/.exec(String(ev.descricao || ""));
    const qty = qm ? pyInt(qm[1]) : null;
    const fits = (b: _Buy) => isNum(total) && b.qty * b.price === Math.trunc(total) && (qty === null || qty === b.qty);
    const exact = this._pending().filter(fits);
    for (const st of ["sorteio", "enviada"]) {
      for (const b of exact) {
        if (b.state === st) return { buy: b, orphan: false };
      }
    }
    const orphans = this._liveOrphans();
    const late = orphans.find((o) => fits(o.buy));
    if (late) return { buy: late.buy, orphan: true };
    if (orphans.length > 0) return null; // ambíguo: melhor não marcar a compra errada como comprada
    const b = this._oldest("sorteio", "enviada");
    return b ? { buy: b, orphan: false } : null;
  }

  _handleEvent(ev: Dict): void {
    const k = ev.k;
    const ks = typeof k === "string" ? k : "";
    if (ks && (ks.startsWith("market") || ks.startsWith("mkt") || ks === "aviso")) {
      this._trace("evento", ev);
    }
    if (k === "marketComprado" && (this._pending().length > 0 || this._orphans.length > 0)) {
      const hit = this._matchPaid(ev);
      const result = { status: "comprado", detail: ev.descricao || "", total: ev.total, moeda: ev.moeda };
      if (hit?.orphan) {
        const o = this._orphans.find((x) => x.buy === hit.buy);
        if (o) {
          this._orphans.splice(this._orphans.indexOf(o), 1);
          o.late.resolve(result);
        }
      } else if (hit) {
        this._settle(hit.buy, result);
      }
    } else if (this._pending().length > 0) {
      if (k === "aviso") {
        this._handleAviso(String(ev.msg || ""));
      } else if (k === "mktSorteio" && ev.tipo === "fim" && ev.levou === false) {
        // só cobre o caso de o servidor usar a janela do sorteio; o resultado final vem em marketComprado
        this._settle(this._oldest("sorteio"), { status: "perdeu_sorteio", detail: tx(tm.perdeuSorteio) });
      }
    }
    if (ks && ks.startsWith("market")) {
      for (const cb of this.events) {
        try {
          cb(ev);
        } catch (err) {
          log.exception(`[${this.accountName}] callback de evento de mercado falhou`, err);
        }
      }
    }
  }

  _handleAviso(msg: string): void {
    const low = msg.toLowerCase();
    if (msg === "market.sorteio") {
      // confirmou a entrada: o resultado vem depois
      const b = this._oldest("enviada");
      if (b !== null && b.state === "enviada") {
        b.state = "sorteio";
      }
    } else if (msg === "market.sorteioPerdeu") {
      this._settle(this._oldest("sorteio", "enviada"), {
        status: "perdeu_sorteio",
        detail: tx(tm.perdeuSorteio),
      });
    } else if (msg.startsWith("market.")) {
      this._settle(this._oldest("enviada"), { status: "recusado", detail: msg });
    } else if (low.includes("anúncio já saiu")) {
      // outro jogador (ou outra conta) levou antes: o servidor avisa em texto, sem prefixo "market."
      this._settle(this._oldest("enviada"), {
        status: "indisponivel",
        detail: tx(tm.jaVendido),
      });
    } else if (low.startsWith("só restam")) {
      const n = /\d+/.exec(msg);
      this._settle(this._oldest("enviada"), {
        status: "indisponivel",
        detail: msg,
        restam: n ? pyInt(n[0]) : 0,
      });
    }
  }

  // ------------------------------------------------------------ envio
  async _send(frame: Dict, urgent = false): Promise<void> {
    if (this._ws === null) {
      throw new MarketError(tx(tm.contaOffline));
    }
    const gap = this._lastSent > 0 ? MIN_GAP_S - (monotonic() - this._lastSent) : 0;
    if (gap > 0 && !urgent) {
      // a compra não espera: cada milissegundo conta no sorteio
      await sleep(gap);
    }
    this._lastSent = monotonic();
    await this._ws.send(JSON.stringify(frame));
  }

  /** Envia `frame` e devolve a primeira resposta que `match` aceitar. */
  async request(frame: Dict, match: (msg: Dict) => boolean, timeout = REQUEST_TIMEOUT_S): Promise<Dict> {
    return this._lock.run(async () => {
      const fut = createDeferred<Dict>();
      this._waiter = [match, fut];
      try {
        await this._send(frame);
        return await withTimeout(fut.promise, timeout);
      } catch (e) {
        if (e instanceof TimeoutError) {
          throw new MarketError(tx(tm.semTempo));
        }
        throw e;
      } finally {
        if (this._waiter !== null && this._waiter[1] === fut) {
          this._waiter = null;
        }
      }
    });
  }

  // ------------------------------------------------------------ consultas
  async itens(elementos: string[] | null = null, categoria = ""): Promise<Dict> {
    const frame: Dict = { t: "market.itens", elemento: "", categoria };
    if (elementos && elementos.length > 0) {
      frame.elementos = elementos;
    }
    return this.request(frame, _matchAba("itens"));
  }

  async medias(): Promise<Dict> {
    return this.request({ t: "market.medias" }, _matchAba("medias"));
  }

  async item(itemId: number, moeda: string): Promise<Dict> {
    const m = _moeda(moeda);
    const id = pyInt(itemId);
    return this.request(
      { t: "market.item", itemId: id, moeda: m },
      _matchAba("item", { itemId: id, moeda: m }),
    );
  }

  async listar(opts: ListarOptions = {}): Promise<Dict> {
    const frame = listarFrame(opts);
    return this.request(frame, _matchAba("vitrine"));
  }

  /** global = vendas de todo o servidor (a "Tabela de preços"); vendas/compras = extrato da conta. */
  async historico(modo = "global", pagina = 0, filtros: Dict | null = null): Promise<Dict> {
    const entry = this.HISTORICOS[modo];
    if (!entry) {
      throw new MarketError(tx(tm.historicoDesconhecido, { modo }));
    }
    const [msgT, aba] = entry;
    this._seq += 1;
    const seq = this._seq;
    const frame: Dict = { t: msgT, pagina: Math.max(0, pyInt(pagina)), seq, ...(filtros ?? {}) };
    return this.request(frame, _matchAba(aba, { seq }));
  }

  /** Um anúncio avulso (o link do chat): {t:"market", aba:"anuncio", id, anuncio}. */
  async anuncio(listingId: number): Promise<Dict> {
    const lid = pyInt(listingId);
    return this.request({ t: "market.anuncio", id: lid }, _matchAba("anuncio", { id: lid }));
  }

  async meus(): Promise<Dict> {
    return this.request({ t: "market.meus" }, _matchAba("meus"));
  }

  /** Carteira de Gemas (saldo, preços, saques, extrato). SOMENTE LEITURA. */
  async orbsPainel(): Promise<Dict> {
    return this.request({ t: "orbs.painel" }, (m) => m.t === "orbs");
  }

  // ------------------------------------------------------------ compra
  /**
   * Compra `qtd` unidades de um anúncio. Resultado: {status, detail, total?}.
   * status: comprado | perdeu_sorteio | indisponivel | recusado | timeout.
   * `preco` é o preço por unidade que o cliente espera pagar (o servidor confere).
   * Em `timeout`, `late` é uma promessa: resolve com o resultado "comprado" se a confirmação chegar atrasada
   * (até ORPHAN_TTL_S, só por total exato), ou null.
   */
  async comprar(
    listingId: number,
    qtd: number,
    preco: number,
    moeda: string,
    timeout = BUY_TIMEOUT_S,
    orphanTtl = ORPHAN_TTL_S,
  ): Promise<Dict> {
    const m = _moeda(moeda);
    if (qtd < 1 || preco < 1) {
      throw new MarketError(tx(tm.positivos));
    }
    const lid = pyInt(listingId);
    const q = pyInt(qtd);
    const p = pyInt(preco);
    const fut = createDeferred<Dict>();
    const buy = new _Buy(lid, q, p, fut);
    this._buys.push(buy); // várias compras ao mesmo tempo na mesma conta: nenhuma espera a outra
    try {
      await this._send({ t: "market.comprar", id: lid, qtd: q, preco: p, moeda: m }, true);
      const off = this.clockOffsetMs;
      log.info(`[${this.accountName}] compra #${lid} enviada (offset do relógio ${off >= 0 ? "+" : ""}${off} ms)`);
      return await withTimeout(fut.promise, timeout);
    } catch (e) {
      if (e instanceof TimeoutError) {
        const late = createDeferred<Dict | null>();
        this._orphans.push({ buy, until: monotonic() + orphanTtl, late });
        const timer = setTimeout(() => this._liveOrphans(), orphanTtl * 1000 + 50);
        timer.unref?.();
        return { status: "timeout", detail: tx(tm.semResposta), late: late.promise };
      }
      throw e;
    } finally {
      const idx = this._buys.indexOf(buy);
      if (idx !== -1) this._buys.splice(idx, 1);
    }
  }
}

export function _moeda(moeda: string): string {
  if (moeda !== "gold" && moeda !== "orb") {
    throw new MarketError(tx(tm.moedaInvalida, { moeda }));
  }
  return moeda;
}
