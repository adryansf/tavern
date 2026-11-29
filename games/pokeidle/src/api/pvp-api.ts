/**
 * Rotas do PVP ranqueado do painel.
 *
 *     GET  /api/pvp                       resumo de cada conta: rank, time, fila, partidas da sessão, histórico
 *     GET  /api/pvp/ladder?pagina=1       tabela do jogo (Top 1.000), compartilhada entre as contas
 *     GET  /api/pvp/monthly?conta=1&pagina=0   Top PVP mensal (arrecadação, faixas, a posição da conta, tabela)
 *     POST /api/pvp/:conta/queue          {action: "enter" | "leave"} entra/sai da fila agora
 *     POST /api/pvp/:conta/auto           {on: bool} liga/desliga a fila automática da conta
 *     POST /api/pvp/auto                  {on: bool} liga/desliga em todas as contas habilitadas
 */
import { isDict, json, msgs, now, pyInt, tx, type Dict, type Msg, type Router } from "@tavern/core";
import { lookOf } from "../sprite-outfit.ts";
import type { AccountConnection } from "../connection.ts";
import type { AccountManager } from "../manager.ts";
import type { Store } from "../store.ts";
import { F, pathInt, validateBody, validateQuery } from "./validate.ts";

export const REASONS: Record<string, Msg> = {
  offline: { pt: "Conta offline.", en: "Account offline.", es: "Cuenta desconectada." },
  level: { pt: "Nível mínimo do PVP não atingido.", en: "Minimum PvP level not reached.", es: "No alcanzaste el nivel mínimo de PvP." },
  team: {
    pt: "Monte a equipe de PVP no jogo antes de entrar na fila.",
    en: "Set up your PvP team in the game before joining the queue.",
    es: "Arma tu equipo de PvP en el juego antes de entrar en la cola.",
  },
};

const m = msgs({
  semContaTabela: {
    pt: "Nenhuma conta online para consultar a tabela.",
    en: "No account online to check the ranking.",
    es: "Ninguna cuenta en línea para consultar la clasificación.",
  },
  semRespostaTabela: {
    pt: "O jogo não respondeu a tabela. Tente de novo.",
    en: "The game didn't send the ranking. Try again.",
    es: "El juego no envió la clasificación. Inténtalo de nuevo.",
  },
  semContaTop: {
    pt: "Nenhuma conta online para consultar o Top mensal.",
    en: "No account online to check the monthly Top.",
    es: "Ninguna cuenta en línea para consultar el Top mensual.",
  },
  semRespostaTop: {
    pt: "O jogo não respondeu o Top mensal. Tente de novo.",
    en: "The game didn't send the monthly Top. Try again.",
    es: "El juego no envió el Top mensual. Inténtalo de nuevo.",
  },
  semConta: { pt: "Conta não encontrada ou desligada.", en: "Account not found or turned off.", es: "Cuenta no encontrada o apagada." },
});

export const QueueIn = { action: F.literal(["enter", "leave"]) };
export const AutoIn = { on: F.bool() };

export function _teamRows(c: AccountConnection): Dict[] {
  const mine = new Map<unknown, Dict>();
  for (const p of (c.estado.pokemons || []) as unknown[]) if (isDict(p)) mine.set(p.id ?? null, p);
  const rows: Dict[] = [];
  for (const pid of c.pvp.team as unknown[]) {
    const p = mine.get(pid);
    if (p === undefined) {
      rows.push({ id: pid, missing: true });
      continue;
    }
    rows.push({
      id: pid, name: p.nome ?? null, level: p.level ?? null, looktype: lookOf(p),
      shiny: !!p.shiny, types: p.tipos || [], power: p.poder ?? null,
    });
  }
  return rows;
}

const RANK_KEYS = ["pontos", "pico", "vitorias", "derrotas", "partidas", "sequencia", "escudo", "tierId", "divisao",
  "divisaoNum", "de", "ate", "progresso", "naFaixa", "larguraFaixa", "posicao", "aguardandoVaga",
  "vagaDecaiu", "faltamPosicoes", "decaiEm"];

export function _rank(r: unknown): Dict | null {
  if (!isDict(r)) return null;
  return Object.fromEntries(RANK_KEYS.filter((k) => k in r).map((k) => [k, r[k]]));
}

export function accountPvp(c: AccountConnection): Dict {
  const pv = c.pvp;
  const est = c.estado;
  const level = pyInt(est.level || 0);
  const t = est.servidorAgora || 0;
  const online = c.canSend;
  const blocker = online ? pv.blocker(level) : "offline";
  const q: Dict = pv.queue;
  return {
    id: c.acc.index,
    nick: c.acc.nick,
    level,
    online,
    vip: ((est.loja || {}).vipAte || 0) > t,
    auto: pv.auto,
    nativeAuto: pv.nativeAuto,
    levelMin: pv.levelMin,
    blocker,
    blockerText: blocker && REASONS[blocker] ? tx(REASONS[blocker]) : null,
    rank: _rank(pv.rank),
    position: pv.position,
    finalPosition: pv.finalPosition,
    finalCut: pv.finalCut,
    rankAt: pv.rankAt,
    totalRanked: pv.totalRanked,
    team: _teamRows(c),
    queue: { on: !!q.na, since: q.desde || 0, size: q.tamanho || 0, waitMs: pv.waitMs() },
    refusal: pv.refusal,
    session: { wins: pv.wins, losses: pv.losses, delta: pv.delta, matches: pv.matches },
    history: (pv.history as Dict[]).map((h) => ({
      id: h.id ?? null, won: !!h.venci, delta: h.delta ?? null,
      opponent: typeof h.oponente === "string" ? h.oponente : ((h.oponente || {}).nick ?? null),
      at: h.criadoEm ?? null,
    })),
  };
}

export function registerPvpRoutes(router: Router, manager: AccountManager, store: Store): void {
  const ladder = manager.pvpLadder;

  const _setAuto = (c: AccountConnection, on: boolean): void => {
    c.pvp.auto = on;
    c.acc = { ...c.acc, pvpAuto: on };
    store.updateAccount(c.acc.index, { options: { pvp_auto: on } }); // sem reiniciar a conexão
  };

  router.get("/api/pvp", () => ({ ts: Math.trunc(now() * 1000), accounts: manager.connections().map(accountPvp) }));

  router.get("/api/pvp/ladder", async (req) => {
    const { pagina } = validateQuery(req, { pagina: F.int({ default: 1 }) });
    const hit = ladder.cached(Math.max(1, Math.min(10, pagina)));
    if (hit) return hit;
    const conn = manager.connections().find((c) => c.canSend) ?? null;
    if (conn === null) return json(409, { error: tx(m.semContaTabela) });
    const data = await ladder.get(pagina, conn);
    if (data === null) return json(504, { error: tx(m.semRespostaTabela) });
    return data;
  });

  /** Top PVP mensal; `conta` escolhe de quem é a posição (a primeira online quando omitida). */
  router.get("/api/pvp/monthly", async (req) => {
    const { conta, pagina } = validateQuery(req, { conta: F.int({ default: 0 }), pagina: F.int({ default: 0 }) });
    const pool = manager.pvpMonthly;
    let conn = conta ? manager.get(conta) : null;
    if (conn === null || !conn.canSend) conn = manager.connections().find((c) => c.canSend) ?? null;
    if (conn === null) return json(409, { error: tx(m.semContaTop) });
    const data = await pool.get(conn, pagina);
    if (data === null) return json(504, { error: tx(m.semRespostaTop) });
    return { ...data, account: conn.acc.index };
  });

  router.post("/api/pvp/auto", (req) => {
    const body = validateBody(req, AutoIn);
    let n = 0;
    for (const c of manager.connections()) {
      _setAuto(c, body.on);
      n += 1;
    }
    return { ok: true, accounts: n };
  });

  router.post("/api/pvp/:acc_id/auto", (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, AutoIn);
    const c = manager.get(accId);
    if (c === null) return json(404, { error: tx(m.semConta) });
    _setAuto(c, body.on);
    return { ok: true, auto: body.on };
  });

  router.post("/api/pvp/:acc_id/queue", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, QueueIn);
    const c = manager.get(accId);
    if (c === null || !c.canSend) return json(409, { error: tx(REASONS.offline!), code: "offline" });
    if (body.action === "leave") {
      await c.pvp.leave();
      return { ok: true };
    }
    const why = await c.pvp.enter(pyInt(c.estado.level || 0));
    if (why) return json(409, { error: REASONS[why] ? tx(REASONS[why]) : why, code: why });
    return { ok: true };
  });
}
