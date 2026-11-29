/**
 * PVP ranqueado: acompanha o rank da conta e entra sozinho na fila de partidas.
 *
 * Protocolo (lido do cliente do jogo):
 *   Cliente -> Servidor   pvp.info {semLadder:1}   rank, time, regras, histórico, fila
 *                         pvp.fila.entrar          entra na fila (a partida é simulada no servidor)
 *                         pvp.fila.sair            sai da fila
 *                         pvp.partida.vista {id}   confirma que a partida foi vista
 *                         pvp.tabela {pagina}      página da tabela (Top 1.000)
 *   Servidor -> Cliente   pvp {rank, time, regras, historico, fila, partida, filaRecusa, ...}
 *                         pvpTabela {...}
 */
import {
  createLogger,
  isAbort,
  isDict,
  isInt,
  isNum,
  monotonic,
  msgs,
  now,
  pyInt,
  sleep,
  sorted,
  TimeoutError,
  tx,
  withTimeout,
  type Dict,
  type FrameSink,
} from "@tavern/core";

const log = createLogger("pvp");

const tm = msgs({
  equipeRecusada: { pt: "O jogo recusou a equipe.", en: "The game refused the team.", es: "El juego rechazó el equipo." },
  contaOffline: { pt: "Conta offline.", en: "Account offline.", es: "Cuenta desconectada." },
  naoConfirmou: {
    pt: "O jogo não confirmou a equipe. Confira no jogo.",
    en: "The game didn't confirm the team. Check in the game.",
    es: "El juego no confirmó el equipo. Revísalo en el juego.",
  },
});

export const LEVEL_MIN = 150; // PVP_NIVEL_MIN do jogo (o servidor manda o valor real em `regras.nivelMin`)
export const TEAM_MAX = 5;
export const BETWEEN_MATCHES_S = 20.0; // PVP_ENTRE_PARTIDAS_MS
export const TICK_S = 1.0;
export const ENTER_GAP_S = 4.0; // mínimo entre dois pedidos de entrada (o servidor pode demorar a confirmar)
export const CONFIRM_S = 12.0; // sem confirmação da fila nesse tempo, pede de novo
export const REFUSE_BACKOFF_S = 45.0; // recusa sem prazo informado
export const REFUSE_BACKOFF_MAX_S = 600.0;
export const INFO_EVERY_S = 90.0; // atualiza o rank de vez em quando (decaimento, posição)
export const HISTORY_KEEP = 20;
export const RECENT_KEEP = 30;

function _num(v: unknown, def = 0): number {
  return isNum(v) ? v : def;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
  done: boolean;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const d: Deferred<T> = {
    promise: null as unknown as Promise<T>,
    done: false,
    resolve: (v: T) => {
      if (d.done) return;
      d.done = true;
      resolve(v);
    },
  };
  d.promise = new Promise<T>((res) => {
    resolve = res;
  });
  return d;
}

export interface PvpManagerOptions {
  auto?: boolean;
  isAutomationPaused?: () => boolean;
}

export class PvpManager {
  accountName: string;
  estado: Dict;
  auto: boolean;
  isAutomationPaused: () => boolean;
  _ws: FrameSink | null = null;
  _seenShapes: Set<string> = new Set();

  rank: Dict | null = null;
  position: number | null = null;
  totalRanked: number | null = null;
  finalPosition: number | null = null; // posição "se a semana acabasse agora"
  finalCut: number | null = null; // PR do último lugar premiado (Top 100)
  rankAt = 0; // ms epoch do último rank recebido
  rules: Dict = {};
  team: number[] = [];
  houses: Dict = {};
  history: Dict[] = [];
  queue: Dict = { na: false, desde: 0, tamanho: 0 };
  queueLocalSince = 0.0; // monotonic de quando a fila passou a valer aqui
  waitUntil = 0.0; // monotonic: espera entre partidas
  lastEnter = 0.0;
  lastInfo = 0.0;
  refusal: Dict | null = null; // {msg, at}
  refusalsInRow = 0;
  nativeAuto = false; // a "fila automática" do jogo (VIP) está ligada
  matches: Dict[] = []; // partidas vistas nesta sessão (mais recente primeiro)
  wins = 0;
  losses = 0;
  delta = 0;
  ready = false;
  _pendingEnter = false;
  _saveWaiters: Array<Deferred<string | null>> = [];

  constructor(
    accountName: string,
    estado: Dict,
    autoOrOpts: boolean | PvpManagerOptions = false,
  ) {
    this.accountName = accountName;
    this.estado = estado;
    if (typeof autoOrOpts === "boolean") {
      this.auto = autoOrOpts;
      this.isAutomationPaused = () => false;
    } else {
      this.auto = Boolean(autoOrOpts.auto ?? false);
      this.isAutomationPaused = autoOrOpts.isAutomationPaused ?? (() => false);
    }
    this._reset();
  }

  _reset(): void {
    this.rank = null;
    this.position = null;
    this.totalRanked = null;
    this.finalPosition = null;
    this.finalCut = null;
    this.rankAt = 0;
    this.rules = {};
    this.team = [];
    this.houses = {};
    this.history = [];
    this.queue = { na: false, desde: 0, tamanho: 0 };
    this.queueLocalSince = 0.0;
    this.waitUntil = 0.0;
    this.lastEnter = 0.0;
    this.lastInfo = 0.0;
    this.refusal = null;
    this.refusalsInRow = 0;
    this.nativeAuto = false;
    this.matches = [];
    this.wins = 0;
    this.losses = 0;
    this.delta = 0;
    this.ready = false;
    this._pendingEnter = false;
    this._saveWaiters = [];
  }

  // --------------------------------------------------------------- conexão
  bind(ws: FrameSink): void {
    this._ws = ws;
    this._resetConnection();
    this.loadFromEstado();
  }

  unbind(): void {
    this._ws = null;
  }

  _resetConnection(): void {
    this.queue = { na: false, desde: 0, tamanho: 0 };
    this.refusal = null;
    this.refusalsInRow = 0;
    this.lastInfo = 0.0;
    this._pendingEnter = false;
  }

  /** O `welcome` já traz o rank e o time; o resto chega com o primeiro `pvp.info`. */
  loadFromEstado(): void {
    const e = this.estado;
    if (isDict(e.pvp)) {
      this.rank = { ...e.pvp };
    }
    if (Array.isArray(e.pvpTime)) {
      this.team = e.pvpTime.filter((i: unknown): i is number => isNum(i)).map((i) => Math.trunc(i)).slice(0, TEAM_MAX);
    }
    if (isDict(e.pvpFila)) {
      this.queue = { ...this.queue, ...e.pvpFila };
    }
    const auto = e.automation;
    this.nativeAuto = Boolean(isDict(auto) && auto.pvpAutoFila);
  }

  async _send(frame: Dict): Promise<boolean> {
    if (this._ws === null) return false;
    try {
      await this._ws.send(JSON.stringify(frame));
      return true;
    } catch (e) {
      // conexão caindo: o supervisor reconecta, aqui só desiste desta tentativa
      const name = e instanceof Error ? e.name : typeof e;
      log.warn(`[${this.accountName}] pvp: não consegui enviar ${frame.t} (${name})`);
      return false;
    }
  }

  async requestInfo(): Promise<void> {
    this.lastInfo = monotonic();
    await this._send({ t: "pvp.info", semLadder: 1 });
  }

  // ---------------------------------------------------------------- frames
  handleFrame(msg: Dict): void {
    const t = msg.t;
    if (t === "estado") {
      const auto = isDict(msg.automation) ? msg.automation : null;
      if (auto !== null) {
        this.nativeAuto = Boolean(auto.pvpAutoFila);
      }
      return;
    }
    if (t !== "pvp") return;
    const keys = sorted(Object.keys(msg));
    const sig = keys.join(",");
    if (!this._seenShapes.has(sig) && this._seenShapes.size < 40) {
      // amostra de cada formato, para o diagnóstico
      this._seenShapes.add(sig);
      log.info(`[${this.accountName}] pvp frame ${JSON.stringify(keys)}: ${JSON.stringify(msg).slice(0, 700)}`);
    }
    if (isDict(msg.rank)) {
      this.rank = msg.rank;
      this.rankAt = Math.trunc(now() * 1000);
    }
    if ("posicao" in msg) {
      this.position = isInt(msg.posicao) ? msg.posicao : null;
    }
    if ("posicaoFinal" in msg) {
      this.finalPosition = isInt(msg.posicaoFinal) ? msg.posicaoFinal : null;
    }
    if ("corteFinal" in msg) {
      this.finalCut = isNum(msg.corteFinal) ? msg.corteFinal : null;
    }
    if ("totalClassificados" in msg) {
      this.totalRanked = isInt(msg.totalClassificados) ? msg.totalClassificados : null;
    }
    if (isDict(msg.regras)) {
      this.rules = msg.regras;
    }
    if (Array.isArray(msg.time)) {
      this.team = msg.time.filter((i: unknown): i is number => isNum(i)).map((i) => Math.trunc(i)).slice(0, TEAM_MAX);
    }
    if (Array.isArray(msg.timeSalvo)) {
      this.team = msg.timeSalvo.filter((i: unknown): i is number => isNum(i)).map((i) => Math.trunc(i)).slice(0, TEAM_MAX);
    }
    if (isDict(msg.casas)) {
      this.houses = msg.casas;
    }
    if (isDict(msg.casasSalvas)) {
      this.houses = msg.casasSalvas;
    }
    if ("timeSalvo" in msg) {
      this._finishSave(null);
    } else if (msg.recusa) {
      const rec = msg.recusa;
      const errText = String(isDict(rec) ? rec.msg ?? "" : rec) || tx(tm.equipeRecusada);
      this._finishSave(errText);
    }
    if (Array.isArray(msg.historico)) {
      this.history = msg.historico.filter((h: unknown): h is Dict => isDict(h)).slice(0, HISTORY_KEEP);
    }
    if (isDict(msg.fila)) {
      this.queue = { ...this.queue, ...msg.fila };
      const cd = msg.fila.cooldownMs;
      if (isNum(cd)) {
        this.waitUntil = monotonic() + Math.max(0.0, cd) / 1000;
      }
      if (this.queue.na) {
        this._pendingEnter = false;
        this.refusalsInRow = 0;
        this.refusal = null;
      }
    }
    const rec = msg.filaRecusa;
    if (rec) {
      this._onRefusal(rec);
    }
    if (msg.filaAutoDesligada) {
      this.nativeAuto = false;
    }
    if (msg.filaAuto || msg.filaRetomada) {
      this._pendingEnter = false;
    }
    if (isDict(msg.partida)) {
      this._onMatch(msg.partida);
    }
  }

  _onRefusal(rec: unknown): void {
    this.queue = { ...this.queue, na: false, desde: 0 };
    this._pendingEnter = false;
    const text = isDict(rec) ? rec.msg : String(rec);
    const rest = isDict(rec) ? _num(rec.restaMs) : 0;
    this.refusalsInRow += 1;
    let delay: number;
    if (rest > 0) {
      delay = rest / 1000 + 0.5;
    } else {
      delay = Math.min(REFUSE_BACKOFF_MAX_S, REFUSE_BACKOFF_S * 2 ** (this.refusalsInRow - 1));
    }
    this.waitUntil = Math.max(this.waitUntil, monotonic() + delay);
    this.refusal = { msg: String(text || ""), at: Math.trunc(now() * 1000) };
    log.info(`[${this.accountName}] pvp: fila recusada (${text}); nova tentativa em ${Math.round(delay)}s`);
  }

  _onMatch(p: Dict): void {
    const won = Boolean(p.venci);
    const delta = pyInt(_num(p.delta));
    const opp = p.oponente;
    const nick = isDict(opp) ? opp.nick : typeof opp === "string" ? opp : "";
    this.queue = { ...this.queue, na: false, desde: 0 };
    this._pendingEnter = false;
    this.refusalsInRow = 0;
    this.refusal = null;
    this.waitUntil = monotonic() + BETWEEN_MATCHES_S;
    if (isDict(this.rank)) {
      this.rank = {
        ...this.rank,
        pontos: _num(p.pontos, _num(this.rank.pontos, 0)),
        partidas: _num(this.rank.partidas) + 1,
        vitorias: _num(this.rank.vitorias) + (won ? 1 : 0),
        derrotas: _num(this.rank.derrotas) + (won ? 0 : 1),
      };
    }
    if (isInt(p.posicao)) {
      this.position = p.posicao;
    }
    this.wins += won ? 1 : 0;
    this.losses += won ? 0 : 1;
    this.delta += delta;
    this.matches.unshift({
      id: p.id ?? null,
      won,
      delta,
      opponent: String(nick || ""),
      points: p.pontos ?? null,
      at: Math.trunc(now() * 1000),
    });
    if (this.matches.length > RECENT_KEEP) {
      this.matches.length = RECENT_KEEP;
    }
    log.info(
      `[${this.accountName}] pvp: ${won ? "vitória" : "derrota"} contra ${nick} (${delta >= 0 ? "+" : ""}${delta})`,
    );
    // O cliente do jogo confirma a partida e atualiza o rank logo depois; sem isso o jogo a trata como não vista.
    if (p.id !== null && p.id !== undefined) {
      void this._afterMatch(p.id).catch((e) => {
        log.debug(`[${this.accountName}] pvp: falha ao confirmar partida`, e);
      });
    }
  }

  async _afterMatch(matchId: unknown): Promise<void> {
    await this._send({ t: "pvp.partida.vista", id: matchId });
    await this.requestInfo();
  }

  _finishSave(error: string | null): void {
    for (const fut of this._saveWaiters) {
      if (!fut.done) fut.resolve(error);
    }
    this._saveWaiters.length = 0;
  }

  /** Salva a equipe do PVP (frame `pvp.time.salvar`) e espera o jogo confirmar. Devolve o erro, ou null se salvou. */
  async saveTeam(ids: number[], houses: Record<string, number>, timeout = 10.0): Promise<string | null> {
    const fut = createDeferred<string | null>();
    this._saveWaiters.push(fut);
    if (!(await this._send({ t: "pvp.time.salvar", pokemonIds: ids, casas: houses }))) {
      const idx = this._saveWaiters.indexOf(fut);
      if (idx !== -1) this._saveWaiters.splice(idx, 1);
      return tx(tm.contaOffline);
    }
    try {
      return await withTimeout(fut.promise, timeout);
    } catch (e) {
      if (e instanceof TimeoutError) {
        return tx(tm.naoConfirmou);
      }
      throw e;
    } finally {
      const idx = this._saveWaiters.indexOf(fut);
      if (idx !== -1) this._saveWaiters.splice(idx, 1);
    }
  }

  // ------------------------------------------------------------- consultas
  get levelMin(): number {
    return pyInt(_num(this.rules.nivelMin, LEVEL_MIN));
  }

  waitMs(): number {
    return Math.max(0, Math.trunc((this.waitUntil - monotonic()) * 1000));
  }

  /** Por que não dá para entrar na fila agora (null = pode). */
  blocker(level: number): string | null {
    if (this._ws === null) return "offline";
    if (level < this.levelMin) return "level";
    if (this.team.length === 0) return "team";
    return null;
  }

  // ------------------------------------------------------------- comandos
  /** Pede a entrada na fila. Devolve o motivo se não der (ver `blocker`). */
  async enter(level: number): Promise<string | null> {
    const why = this.blocker(level);
    if (why) return why;
    if (this.queue.na) return null;
    this._pendingEnter = true;
    this.lastEnter = monotonic();
    await this._send({ t: "pvp.fila.entrar" });
    return null;
  }

  async leave(): Promise<void> {
    this._pendingEnter = false;
    await this._send({ t: "pvp.fila.sair" });
  }

  // ------------------------------------------------------------------ loop
  /** Tarefa de fundo (vive enquanto a conexão viver). `levelOf()` devolve o nível atual da conta. */
  async runForever(signal: AbortSignal, levelOf: () => number): Promise<void>;
  async runForever(levelOf: () => number, signal?: AbortSignal): Promise<void>;
  async runForever(
    a: AbortSignal | (() => number),
    b?: (() => number) | AbortSignal,
  ): Promise<void> {
    const signal = typeof a === "function" ? (b as AbortSignal | undefined) : a;
    const levelOf = typeof a === "function" ? a : (b as () => number);
    await sleep(2.0, signal);
    await this.requestInfo();
    while (!signal?.aborted) {
      await sleep(TICK_S, signal);
      try {
        await this._tick(levelOf());
      } catch (e) {
        if (isAbort(e)) throw e;
        log.exception(`[${this.accountName}] pvp: falha no ciclo`, e);
        await sleep(5.0, signal);
      }
    }
  }

  async _tick(level: number): Promise<void> {
    const tNow = monotonic();
    if (this.lastInfo === 0 || tNow - this.lastInfo >= INFO_EVERY_S) {
      await this.requestInfo();
    }
    if (!this.auto || this.nativeAuto || this.isAutomationPaused()) {
      // a fila automática do jogo (VIP) já faz o serviço, ou automação pausada
      return;
    }
    if (this.queue.na) return;
    if (this._pendingEnter && this.lastEnter > 0 && tNow - this.lastEnter < CONFIRM_S) return;
    if (tNow < this.waitUntil || (this.lastEnter > 0 && tNow - this.lastEnter < ENTER_GAP_S)) return;
    if (this.blocker(level)) return;
    await this.enter(level);
  }
}
