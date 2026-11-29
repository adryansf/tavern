/**
 * Rotas do painel para os recursos de features.ts (auto-venda, prey, boss, banco, anúncios, oferenda/sacrifício).
 *
 * Ações irreversíveis (enviar coins, anunciar/cancelar no mercado, oferenda, sacrifício) exigem `confirm: true` no
 * corpo e só acontecem por pedido explícito do usuário — nada aqui roda sozinho.
 */
import { ConnectionClosedError, Mutex, Res, json, msgs, pyFloat, pyInt, sorted, tx, type Dict, type Router } from "@tavern/core";
import type { AccountConnection } from "../connection.ts";
import { BANK_MIN, NICK_OK, FeatureError, destroyBlockReason } from "../features.ts";
import type { AccountManager } from "../manager.ts";
import type { Store } from "../store.ts";
import { F, opt, pathInt, validateBody } from "./validate.ts";

export const ToggleIn = { ativo: F.bool() };
export const PreyRollIn = { cartela: F.int({ ge: 0, le: 1 }) };
export const PreyChooseIn = { cartela: F.int({ ge: 0, le: 1 }), pk: F.int({ ge: 1 }) };
export const BossAutoIn = { ativo: F.bool(), key: F.str({ minLength: 1, maxLength: 64 }) };
export const BossEnterIn = { key: F.str({ minLength: 1, maxLength: 64 }) };
export const ConsolidateIn = {
  target: F.str({ minLength: 3, maxLength: 16 }),
  accounts: F.list(F.int(), { minLength: 1, maxLength: 200 }),
  reserve: F.int({ default: 0, ge: 0 }),
  confirm: F.bool({ default: false }),
};
export const ListingIn = {
  tipo: F.literal(["item", "pokemon"]),
  itemId: opt(F.int({ ge: 1 })),
  pokemonId: opt(F.int({ ge: 1 })),
  qtd: F.int({ default: 1, ge: 1, le: 1_000_000 }),
  preco: F.int({ ge: 1 }),
  moeda: F.literal(["gold", "orb"], { default: "gold" }),
  dias: opt(F.int({ ge: 1, le: 365 })),
  confirm: F.bool({ default: false }),
};
export const ListingEditIn = {
  preco: opt(F.int({ ge: 1 })),
  moeda: opt(F.literal(["gold", "orb"])),
  dias: opt(F.int({ ge: 1, le: 365 })),
  confirm: F.bool({ default: false }),
};
export const ConfirmIn = { confirm: F.bool({ default: false }) };
export const DestroyIn = {
  pokemonIds: F.list(F.int(), { minLength: 1, maxLength: 50 }),
  confirm: F.bool({ default: false }),
};

export function _err(msg: string, code = 400): Res {
  return json(code, { error: msg });
}

const m = msgs({
  semConta: { pt: "conta não encontrada ou desligada", en: "account not found or turned off", es: "cuenta no encontrada o apagada" },
  offline: { pt: "A conta está offline.", en: "The account is offline.", es: "La cuenta está desconectada." },
  contaOffline: { pt: "conta offline", en: "account offline", es: "cuenta desconectada" },
  nickInvalido: { pt: "Nick de destino inválido.", en: "Invalid target nick.", es: "Nick de destino no válido." },
  emAndamento: {
    pt: "Já há uma transferência em andamento.",
    en: "A transfer is already in progress.",
    es: "Ya hay una transferencia en curso.",
  },
  nada: { pt: "Nada para alterar.", en: "Nothing to change.", es: "Nada que cambiar." },
  semProtegidos: {
    pt: "O jogo não devolveu a lista de protegidos.",
    en: "The game didn't return the protected list.",
    es: "El juego no devolvió la lista de protegidos.",
  },
});

export const NEED_CONFIRM = msgs({
  x: {
    pt: "Ação irreversível: envie confirm=true para confirmar.",
    en: "Irreversible action: send confirm=true to confirm.",
    es: "Acción irreversible: envía confirm=true para confirmar.",
  },
}).x;

/** Envio que falha porque a conta caiu no meio (sendFrame lança). */
export const isRes = (x: unknown): x is Res => x instanceof Res;

export const isRuntimeError = (e: unknown): e is Error =>
  e instanceof ConnectionClosedError || (e instanceof Error && e.constructor === Error);

export function registerFeatureRoutes(router: Router, manager: AccountManager, store: Store): void {
  const consolidateLock = new Mutex();

  function onlineConn(accId: number): AccountConnection | Res {
    const conn = manager.get(accId);
    if (conn == null) return _err(tx(m.semConta), 404);
    if (!conn.canSend) return _err(tx(m.offline), 409);
    return conn;
  }

  async function run<T>(p: () => Promise<T>): Promise<T | Res> {
    try {
      return await p();
    } catch (e) {
      if (e instanceof FeatureError) return _err(e.message);
      if (isRuntimeError(e)) return _err(e.message || tx(m.contaOffline), 409); // send_frame com a conta caindo no meio
      throw e;
    }
  }

  // ------------------------------------------------------------------ visão geral
  router.get("/api/accounts/:acc_id/features", (req) => {
    const accId = pathInt(req, "acc_id");
    const conn = manager.get(accId);
    if (conn == null) return _err(tx(m.semConta), 404);
    return conn.features.view();
  });

  // ------------------------------------------------------------------ 1) Auto-venda do Depot
  /** Liga/desliga a Auto Venda do Depot do próprio jogo (o estado fica salvo no jogo). */
  router.post("/api/accounts/:acc_id/features/auto-venda", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, ToggleIn);
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    const res = await run(() => conn.features.setAutoVendaDepot(body.ativo));
    if (isRes(res)) return res;
    return { ok: true, autoVendaDepot: res };
  });

  // ------------------------------------------------------------------ 5) Prey
  /** Prey diário automático (opt-in, só a roletada grátis). Persiste nas opções da conta. */
  router.post("/api/accounts/:acc_id/features/auto-prey", (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, ToggleIn);
    const conn = manager.get(accId);
    if (conn == null) return _err(tx(m.semConta), 404);
    const ativo = Boolean(body.ativo);
    conn.acc = { ...conn.acc, autoPrey: ativo };
    store.updateAccount(accId, { options: { auto_prey: ativo } });
    if (ativo) conn.features._lastPreyTick = 0.0;
    return { ok: true, autoPrey: ativo };
  });

  /** Roletada GRÁTIS do dia numa cartela (não há roletada paga pelo painel). */
  router.post("/api/accounts/:acc_id/prey/roll", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, PreyRollIn);
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    return run(() => conn.features.preyRollFree(body.cartela));
  });

  router.post("/api/accounts/:acc_id/prey/choose", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, PreyChooseIn);
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    return run(() => conn.features.preyChoose(body.cartela, body.pk));
  });

  // ------------------------------------------------------------------ 6) Boss
  /** Repetição automática do boss do próprio jogo (`boss.auto`): ao fim da luta cura e volta. */
  router.post("/api/accounts/:acc_id/boss/auto", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, BossAutoIn);
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    return run(() => conn.features.bossAuto(body.ativo, body.key));
  });

  router.post("/api/accounts/:acc_id/boss/enter", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, BossEnterIn);
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    return run(() => conn.features.bossEnter(body.key));
  });

  router.post("/api/accounts/:acc_id/boss/leave", async (req) => {
    const accId = pathInt(req, "acc_id");
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    return run(() => conn.features.bossLeave());
  });

  // ------------------------------------------------------------------ 3) Juntar coins
  function consolidatePlan(body: Dict): Dict[] {
    const out: Dict[] = [];
    for (const accId of new Set<number>(body.accounts)) {
      const conn = manager.get(accId);
      if (conn == null) {
        out.push({ account: `acc${accId}`, id: accId, nick: null, gold: 0, level: 0, amount: 0,
          fee: 0, net: 0, status: "skip", detail: tx(m.semConta) });
        continue;
      }
      out.push(conn.features.bankPlan(body.target.trim(), body.reserve));
    }
    return out;
  }

  function planSummary(plan: Dict[]): Dict {
    const ok = plan.filter((p) => p.status === "ok");
    const s = (k: string) => ok.reduce((a, p) => a + (p[k] as number), 0);
    return { accounts: ok.length, amount: s("amount"), fee: s("fee"), net: s("net") };
  }

  /** Simula o "Juntar coins": quanto cada conta enviaria ao destino (nada é enviado). */
  router.post("/api/coins/consolidate/preview", (req) => {
    const body = validateBody(req, ConsolidateIn);
    if (!NICK_OK.test(body.target.trim())) return _err(tx(m.nickInvalido));
    const plan = consolidatePlan(body);
    return { ok: true, target: body.target.trim(), reserve: body.reserve, min: BANK_MIN,
      plan, total: planSummary(plan) };
  });

  /**
   * Envia (banco.coins) o ouro acima da reserva de cada conta escolhida para o nick de destino.
   * IRREVERSÍVEL (taxa de 15% queimada): exige confirm=true; uma conta por vez; nunca automático.
   */
  router.post("/api/coins/consolidate", async (req) => {
    const body = validateBody(req, ConsolidateIn);
    if (!body.confirm) return _err(tx(NEED_CONFIRM));
    const target: string = body.target.trim();
    if (!NICK_OK.test(target)) return _err(tx(m.nickInvalido));
    if (consolidateLock.locked) return _err(tx(m.emAndamento), 409);
    return consolidateLock.run(async () => {
      const results: Dict[] = [];
      for (const p of consolidatePlan(body)) {
        if (p.status !== "ok") {
          results.push(p);
          continue;
        }
        const conn = manager.get(p.id);
        if (conn == null) {
          results.push({ ...p, ok: false, status: "offline", detail: tx(m.contaOffline) });
          continue;
        }
        let res: Dict;
        try {
          res = await conn.features.bankSend(target, p.amount);
        } catch (e) {
          if (e instanceof FeatureError) res = { ok: false, status: "recusado", detail: e.message };
          else if (isRuntimeError(e)) res = { ok: false, status: "offline", detail: e.message || tx(m.contaOffline) };
          else throw e;
        }
        const rest = Object.fromEntries(Object.entries(res).filter(([k]) => k !== "ok"));
        results.push({ ...p, ...rest, ok: Boolean(res.ok) });
      }
      const sent = results.filter((x) => x.status === "enviado");
      const s = (k: string) => sent.reduce((a, x) => a + ((x[k] as number) ?? 0), 0);
      return { ok: true, target, results,
        total: { accounts: sent.length, amount: s("amount"), fee: s("fee"), net: s("net") } };
    });
  });

  // ------------------------------------------------------------------ 4) Vender no mercado
  /** Cria um anúncio (`market.criar`). Item: dias=null. Pokémon (experimental): paga a estadia em coins. */
  router.post("/api/accounts/:acc_id/market/listings", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, ListingIn);
    if (!body.confirm) return _err(tx(NEED_CONFIRM));
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    return run(() => conn.features.marketCreate({
      tipo: body.tipo, itemId: body.itemId, pokemonId: body.pokemonId, qtd: body.qtd,
      preco: body.preco, moeda: body.moeda, dias: body.dias }));
  });

  /** Remove um anúncio próprio (`market.cancelar`); o item/pokémon volta para a conta. */
  router.post("/api/accounts/:acc_id/market/listings/:listing_id/cancel", async (req) => {
    const accId = pathInt(req, "acc_id");
    const listingId = pathInt(req, "listing_id");
    const body = validateBody(req, ConfirmIn);
    if (!body.confirm) return _err(tx(NEED_CONFIRM));
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    return run(() => conn.features.marketCancel(listingId));
  });

  /** Troca o preço/moeda (`market.editar`) e/ou estende a estadia de um pokémon (`market.estender`). */
  router.patch("/api/accounts/:acc_id/market/listings/:listing_id", async (req) => {
    const accId = pathInt(req, "acc_id");
    const listingId = pathInt(req, "listing_id");
    const body = validateBody(req, ListingEditIn);
    if (!body.confirm) return _err(tx(NEED_CONFIRM));
    if (body.preco === null && !body.dias) return _err(tx(m.nada));
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    return run(() => conn.features.marketEdit(listingId, { preco: body.preco, moeda: body.moeda, dias: body.dias }));
  });

  // ------------------------------------------------------------------ 7) Oferenda / Sacrifício
  /** Pokémon do Depot com o motivo de bloqueio (shiny, coleção, equipe, protegido...). Pede os protegidos ao jogo. */
  router.get("/api/accounts/:acc_id/destroy/candidates", async (req) => {
    const accId = pathInt(req, "acc_id");
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    let prot: number[] | null;
    try {
      prot = await conn.features.fetchProtegidos();
    } catch (e) {
      if (isRuntimeError(e)) return _err(e.message || tx(m.contaOffline), 409);
      throw e;
    }
    if (prot == null) return _err(tx(m.semProtegidos), 502);
    const est = conn.estado;
    const protSet = new Set(prot);
    let rows: Dict[] = [];
    for (const pk of (est.pokemons as unknown[]) || []) {
      if (!(typeof pk === "object" && pk !== null && !Array.isArray(pk))) continue;
      const p = pk as Dict;
      const why = destroyBlockReason(p, est, protSet);
      rows.push({ id: p.id ?? null, nome: p.nome ?? null, speciesId: p.speciesId ?? null,
        level: p.level ?? null, nota: p.nota ?? null, shiny: Boolean(p.shiny),
        looktype: p.looktype ?? null, allowed: why == null, reason: why ?? null });
    }
    rows = sorted(rows, (x) => [x.allowed ? 0 : 1, pyFloat(x.nota || 0), pyInt(x.level || 0)]);
    return { ok: true, protegidos: prot.length, pokemons: rows };
  });

  async function destroy(kind: string, accId: number, body: Dict): Promise<unknown> {
    if (!body.confirm) return _err(tx(NEED_CONFIRM));
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    const res = await run(() => conn.features.destroy(kind, body.pokemonIds));
    if (!isRes(res) && typeof res === "object" && res !== null && (res as Dict).blocked) return json(400, res);
    return res;
  }

  /** Gira a Oferenda com até 5 pokémon escolhidos (`oferenda.girar`). DESTRÓI os pokémon: confirm=true. */
  router.post("/api/accounts/:acc_id/oferenda", (req) => {
    const accId = pathInt(req, "acc_id");
    return destroy("oferenda", accId, validateBody(req, DestroyIn));
  });

  /** Sacrifica até 50 pokémon escolhidos (`sacrificio.sacrificar`). DESTRÓI os pokémon: confirm=true. */
  router.post("/api/accounts/:acc_id/sacrificio", (req) => {
    const accId = pathInt(req, "acc_id");
    return destroy("sacrificio", accId, validateBody(req, DestroyIn));
  });

  /** Resgata o boost de XP do nível alcançado na barra do Sacrifício (`sacrificio.resgatar`). */
  router.post("/api/accounts/:acc_id/sacrificio/resgatar", async (req) => {
    const accId = pathInt(req, "acc_id");
    const conn = onlineConn(accId);
    if (isRes(conn)) return conn;
    return run(() => conn.features.sacrificioResgatar());
  });
}
