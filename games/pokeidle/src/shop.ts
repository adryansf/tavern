/**
 * Compras na loja (shop.buy), baseado exclusivamente em spec do protocolo.
 *
 * Regras da spec aplicadas:
 *   - `shop.buy` não confirma sucesso por si só; a confirmação autoritativa é `batalha.ev[].k == "compra"`.
 *   - Não calcular gasto pela diferença de `estado.gold`; usar `compra.gasto`.
 *   - A automação deve aguardar `k:"compra"` antes de disparar a próxima compra.
 *
 * IDs de Potion:
 *   200 Small Potion, 201 Great Potion, 202 Ultra Potion,
 *   203 Hyper Potion, 204 Ultimate Potion, 70070 Golden Potion.
 */
import {
  createLogger,
  fmtThousands,
  isInt,
  monotonic,
  msgs,
  pyInt,
  TimeoutError,
  tx,
  withTimeout,
  type Dict,
  type FrameSink,
} from "@tavern/core";

const log = createLogger("shop");

const tm = msgs({
  reiniciada: {
    pt: "conexão reiniciada antes da confirmação",
    en: "connection restarted before confirmation",
    es: "conexión reiniciada antes de la confirmación",
  },
  recusada: { pt: "Compra recusada pelo servidor", en: "Purchase refused by the server", es: "Compra rechazada por el servidor" },
  contaOffline: { pt: "conta offline", en: "account offline", es: "cuenta desconectada" },
  vendaEmAndamento: {
    pt: "já há uma venda em andamento para esta conta",
    en: "a sale is already in progress for this account",
    es: "ya hay una venta en curso para esta cuenta",
  },
  semConfirmacao: {
    pt: "sem confirmação do servidor (timeout)",
    en: "no confirmation from the server (timeout)",
    es: "sin confirmación del servidor (timeout)",
  },
  falhaEnvio: {
    pt: "Falha ao enviar pedido de compra ({erro})",
    en: "Failed to send purchase request ({erro})",
    es: "Error al enviar la solicitud de compra ({erro})",
  },
  semConfirmacaoApos: {
    pt: "Sem confirmação do servidor após {s}s (verifique se há Gold suficiente)",
    en: "No confirmation from the server after {s}s (check that there's enough gold)",
    es: "Sin confirmación del servidor tras {s}s (verifica que haya oro suficiente)",
  },
  piso: {
    pt: "Compra bloqueada pelo piso de segurança ({reserva} Gold)",
    en: "Purchase blocked by the safety floor ({reserva} gold)",
    es: "Compra bloqueada por el mínimo de seguridad ({reserva} de oro)",
  },
});

// spec do protocolo §15.7
export const KNOWN_POTION_IDS: ReadonlySet<number> = new Set([200, 201, 202, 203, 204, 70070]);
// Revives compráveis na loja NPC (205 = Revive, 206 = Max Revive).
export const KNOWN_REVIVE_IDS: ReadonlySet<number> = new Set([205, 206]);
// Ordem de fallback (da mais forte para a mais simples) quando a poção equipada zera.
export const POTION_FALLBACK_ORDER: readonly number[] = [70070, 204, 203, 202, 201, 200];
// spec do protocolo §15.4: a Beast Ball (5) não é vendida na loja NPC.
export const BUYABLE_BALL_IDS: ReadonlySet<number> = new Set([1, 2, 3, 4]);
export const BUY_CONFIRM_TIMEOUT_S = 20; // sem k:"compra" depois disso, libera a próxima tentativa
export const SELL_CONFIRM_TIMEOUT_S = 20; // sem k:"venda" depois disso, desiste de esperar
export const BUY_ERROR_ALERT_COOLDOWN_S = 300; // no máximo 1 alerta de erro por item a cada 5 min
export const RESERVE_ALERT_COOLDOWN_S = 600; // no máximo 1 alerta de piso de ouro a cada 10 min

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

export class ShopManager {
  accountName: string;
  estado: Dict;
  _ws: FrameSink | null = null;
  _awaiting: [string, number, number] | null = null; // [kind, id, qty] aguardando k="compra"
  _awaitingSince = 0.0;
  _pendingSell: Deferred<Dict> | null = null; // shop.sellAllPokemons aguardando k="venda"
  _lastErrorAlert: Map<string, number> = new Map();
  onBuyError: ((kind: string, itemId: number, qty: number, reason: string) => void) | null = null;

  constructor(accountName: string, estado: Dict) {
    this.accountName = accountName;
    this.estado = estado;
  }

  bind(ws: FrameSink): void {
    this._ws = ws;
    this._awaiting = null;
    if (this._pendingSell !== null && !this._pendingSell.done) {
      this._pendingSell.reject(new Error(tx(tm.reiniciada)));
    }
    this._pendingSell = null;
  }

  _emitBuyError(kind: string, itemId: number, qty: number, reason: string): void {
    if (!this.onBuyError) return;
    const tNow = monotonic();
    const key = `${kind}:${itemId}`;
    const prev = this._lastErrorAlert.get(key) ?? -1e9;
    if (tNow - prev < BUY_ERROR_ALERT_COOLDOWN_S) return;
    this._lastErrorAlert.set(key, tNow);
    try {
      this.onBuyError(kind, itemId, qty, reason);
    } catch {
      log.debug(`[${this.accountName}] falha no callback onBuyError`);
    }
  }

  // ------------------------------------------------------------ frames
  handleFrame(msg: Dict): void {
    const t = msg.t;
    if (t === "erro" && this._awaiting !== null) {
      const [kind, itemId, qty] = this._awaiting;
      this._awaiting = null;
      const reason = String(msg.mensagem || msg.msg || msg.chave || tx(tm.recusada));
      log.warn(`[${this.accountName}] erro ao comprar ${kind} id=${itemId} x${qty}: ${reason}`);
      this._emitBuyError(kind, itemId, qty, reason);
      return;
    }
    if (t !== "batalha") return;
    for (const ev of msg.ev ?? []) {
      if (ev.k === "compra") {
        log.info(`[${this.accountName}] compra confirmada: ${ev.nome} x${ev.qtd} (gasto=${ev.gasto} gold)`);
        if (this._awaiting !== null) {
          this._lastErrorAlert.delete(`${this._awaiting[0]}:${this._awaiting[1]}`);
        }
        this._awaiting = null;
      } else if (ev.k === "venda") {
        log.info(`[${this.accountName}] venda confirmada: ${ev.nome} (qtd=${ev.qtd} ganho=${ev.ganho} gold)`);
        if (this._pendingSell !== null && !this._pendingSell.done) {
          this._pendingSell.resolve({
            label: ev.nome ?? null,
            qty: ev.qtd ?? null,
            gained: ev.ganho ?? null,
          });
        }
      }
    }
  }

  // ----------------------------------------------------------- comando
  /**
   * Cliente → Servidor: shop.sellAllPokemons (spec do protocolo §17). Vende todo o Depot
   * (Pokémon trancados/protegidos ficam preservados).
   * Confirmação autoritativa: batalha.ev[].k == "venda".
   */
  async sellAllPokemons(timeout = SELL_CONFIRM_TIMEOUT_S): Promise<Dict> {
    if (this._ws === null) {
      throw new Error(tx(tm.contaOffline));
    }
    if (this._pendingSell !== null && !this._pendingSell.done) {
      throw new Error(tx(tm.vendaEmAndamento));
    }
    const fut = createDeferred<Dict>();
    this._pendingSell = fut;
    await this._ws.send(JSON.stringify({ t: "shop.sellAllPokemons" }));
    log.info(`[${this.accountName}] shop.sellAllPokemons enviado`);
    try {
      return await withTimeout(fut.promise, timeout);
    } catch (e) {
      if (e instanceof TimeoutError) {
        throw new Error(tx(tm.semConfirmacao));
      }
      throw e;
    } finally {
      if (this._pendingSell === fut) {
        this._pendingSell = null;
      }
    }
  }

  /**
   * Cliente → Servidor: shop.buy. Não dispara se já há uma compra em voo aguardando k:"compra".
   */
  async buy(kind: string, itemId: number, qty: number): Promise<boolean> {
    if (this._ws === null) {
      throw new Error("ShopManager.bind(ws) não foi chamado");
    }
    if (this.awaitingConfirmation) {
      return false;
    }
    this._awaiting = [kind, itemId, qty];
    this._awaitingSince = monotonic();
    try {
      await this._ws.send(JSON.stringify({ t: "shop.buy", kind, id: itemId, qty }));
    } catch (e) {
      this._awaiting = null;
      const errName = e instanceof Error ? e.name : typeof e;
      this._emitBuyError(kind, itemId, qty, tx(tm.falhaEnvio, { erro: errName }));
      throw e;
    }
    log.info(`[${this.accountName}] shop.buy kind=${kind} id=${itemId} qty=${qty} enviado`);
    return true;
  }

  get awaitingConfirmation(): boolean {
    if (this._awaiting !== null && monotonic() - this._awaitingSince > BUY_CONFIRM_TIMEOUT_S) {
      const [kind, itemId, qty] = this._awaiting;
      log.warn(`[${this.accountName}] sem confirmação de compra de ${JSON.stringify(this._awaiting)} em ${BUY_CONFIRM_TIMEOUT_S}s; liberando`);
      this._awaiting = null;
      this._emitBuyError(
        kind,
        itemId,
        qty,
        tx(tm.semConfirmacaoApos, { s: BUY_CONFIRM_TIMEOUT_S }),
      );
    }
    return this._awaiting !== null;
  }
}

export interface AutoRestockOptions {
  kind: string; // "item" (Potion/Revive) | "ball"
  getIds: () => number[];
  threshold: number;
  qty: number;
  goldReserve?: number | (() => number);
  isAutomationPaused?: () => boolean;
}

/**
 * Repõe automaticamente um item (Potion, Revive ou Ball) quando o estoque cai
 * ABAIXO de `threshold`, comprando sempre `qty` unidades.
 */
export class AutoRestock {
  static readonly RETRY_S = 30; // não repete a compra do mesmo ID antes disso (ex.: gold insuficiente)
  RETRY_S = AutoRestock.RETRY_S;

  accountName: string;
  estado: Dict;
  shop: ShopManager;
  kind: string;
  _getIds: () => number[];
  threshold: number;
  qty: number;
  _goldReserve: number | (() => number);
  isAutomationPaused: () => boolean;
  _lastTry: Map<number, number> = new Map();
  _lastReserveAlert: Map<number, number> = new Map();

  constructor(accountName: string, estado: Dict, shop: ShopManager, opts: AutoRestockOptions) {
    this.accountName = accountName;
    this.estado = estado;
    this.shop = shop;
    this.kind = opts.kind;
    this._getIds = opts.getIds;
    this.threshold = opts.threshold;
    this.qty = opts.qty;
    this._goldReserve = opts.goldReserve ?? 0;
    this.isAutomationPaused = opts.isAutomationPaused ?? (() => false);
  }

  _stock(itemId: number): number {
    const bucket = this.kind === "ball" ? "balls" : "items";
    const raw = (this.estado[bucket] ?? {})[String(itemId)];
    return pyInt(raw || 0, 0);
  }

  _belowGoldReserve(): boolean {
    const reserve = Math.max(0, pyInt(_live(this._goldReserve) || 0, 0));
    if (reserve <= 0) return false;
    const gold = pyInt(this.estado.gold || 0, 0);
    return gold <= reserve;
  }

  async checkAndRestock(): Promise<void> {
    if (this.isAutomationPaused()) return;
    if (this.shop.awaitingConfirmation) return;
    const tNow = monotonic();
    const belowReserve = this._belowGoldReserve();
    for (const itemId of this._getIds()) {
      const stock = this._stock(itemId);
      if (stock >= this.threshold || tNow - (this._lastTry.get(itemId) ?? -1e9) < this.RETRY_S) {
        continue;
      }
      if (belowReserve) {
        if (tNow - (this._lastReserveAlert.get(itemId) ?? -1e9) >= RESERVE_ALERT_COOLDOWN_S) {
          this._lastReserveAlert.set(itemId, tNow);
          const reserve = Math.max(0, pyInt(_live(this._goldReserve) || 0, 0));
          this.shop._emitBuyError(
            this.kind,
            itemId,
            this.qty,
            tx(tm.piso, { reserva: fmtThousands(reserve) }),
          );
        }
        return;
      }
      this._lastTry.set(itemId, tNow);
      if (await this.shop.buy(this.kind, itemId, this.qty)) {
        log.info(
          `[${this.accountName}] estoque de ${this.kind} id=${itemId} baixo (${stock} < ${this.threshold}); comprando ${this.qty}`,
        );
      }
      return; // uma compra por vez (aguarda k:"compra")
    }
  }
}

/** Aceita um valor fixo ou uma função que o devolve na hora (para trocar a escolha sem reconectar). */
export function _live<T>(value: T | (() => T)): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

export function potionIdsResolver(
  estado: Dict,
  getActivePokemon: () => Dict | null,
  potionId: number | null | (() => number | null),
): () => number[] {
  return function resolve(): number[] {
    const pid = _live(potionId);
    if (pid !== null && pid !== undefined) return [pid];
    const rawAuto: unknown[] = estado.automation?.potionIds ?? [];
    const autoIds = rawAuto.filter((i): i is number => isInt(i) && KNOWN_POTION_IDS.has(i));
    if (autoIds.length > 0) {
      // Só a 1ª poção (a realmente equipada/exibida no card): o jogo manda a fila inteira [200,201,202,203,204].
      return autoIds.slice(0, 1);
    }
    const pk = getActivePokemon();
    const held = pk ? pk.heldItemId : null;
    if (isInt(held) && KNOWN_POTION_IDS.has(held)) {
      return [held];
    }
    return [];
  };
}

export function ballIdsResolver(
  estado: Dict,
  ballPriority: readonly number[],
  ballId: number | null | (() => number | null),
): () => number[] {
  return function resolve(): number[] {
    const bid = _live(ballId);
    if (bid !== null && bid !== undefined) {
      return BUYABLE_BALL_IDS.has(bid) ? [bid] : [];
    }
    const rawIds: number[] = (estado.automation?.ballIds ?? []).filter((i: unknown): i is number => isInt(i));
    if (rawIds.length > 0) {
      // Só a 1ª bola equipada na fila da automação (se for comprável na loja NPC).
      return BUYABLE_BALL_IDS.has(rawIds[0]!) ? [rawIds[0]!] : [];
    }
    return ballPriority.filter((i) => BUYABLE_BALL_IDS.has(i)).slice(0, 1);
  };
}

/** Resolve qual Revive (205 Revive ou 206 Max Revive) repor automaticamente (sempre só 1). */
export function reviveIdsResolver(
  estado: Dict,
  reviveId: number | null | (() => number | null),
): () => number[] {
  return function resolve(): number[] {
    const rid = _live(reviveId);
    if (rid !== null && rid !== undefined) {
      return KNOWN_REVIVE_IDS.has(rid) ? [rid] : [];
    }
    const rawAuto: unknown[] = estado.automation?.reviveIds ?? [];
    const autoIds = rawAuto.filter((i): i is number => isInt(i) && KNOWN_REVIVE_IDS.has(i));
    if (autoIds.length > 0) {
      return autoIds.slice(0, 1);
    }
    return [205];
  };
}
