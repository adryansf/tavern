/**
 * Rotas do Mercado do painel: preços, anúncios, histórico, carteira (só leitura), alertas e sniper.
 *
 * Todas exigem o cofre destrancado (middleware do Auth).
 * Nada aqui saca Gemas nem envia Coins: o painel só LÊ a carteira.
 */
import { HttpError, Res, createLogger, json, msgs, now, pyInt, sorted, tx, type Dict, type Router } from "@tavern/core";
import { POKEMON_NAMES } from "../data/game-data.ts";
import { CRITERIOS_LISTAR, FAIXAS_LISTAR, MarketError } from "../market.ts";
import { fichaCandidato } from "../market-vale.ts";
import { priceQuote } from "../market-pricing.ts";
import { findSpecies, speciesMap } from "./pvp-team-api.ts";
import * as marketHub from "../market-hub.ts";
import { HubClient, HubError } from "../market-hub.ts";
import type { MarketService } from "../market-service.ts";
import { todayKey } from "../market-service.ts";
import * as marketStats from "../market-stats.ts";
import type { AccountManager } from "../manager.ts";
import type { Store } from "../store.ts";
import { F, opt, pathInt, validate, validateBody, validateQuery, type Schema } from "./validate.ts";

const log = createLogger("market");
export const MAX_RULES = 40;
export const ELEMENTS: ReadonlySet<string> = new Set(["", "NORMAL", "FIRE", "WATER", "GRASS", "ELECTRIC", "ICE",
  "FIGHTING", "POISON", "GROUND", "FLYING", "PSYCHIC", "BUG", "ROCK", "GHOST", "DRAGON", "DARK", "STEEL", "FAIRY"]);

export const RuleIn: Schema = {
  kind: F.literal(["alert", "snipe"]),
  enabled: F.bool({ default: true }),
  target: F.literal(["item", "pokemon"], { default: "item" }),
  item_id: opt(F.int({ ge: 1, le: 10_000_000 })),
  name: F.str({ default: "", maxLength: 80 }),
  busca: F.str({ default: "", maxLength: 40 }),
  elemento: F.str({ default: "", maxLength: 12 }),
  so_shiny: F.bool({ default: false }),
  so_p5: F.bool({ default: false }),
  iv_min: opt(F.int({ ge: 0, le: 100 })),
  nivel_min: opt(F.int({ ge: 1, le: 1000 })),
  moeda: F.literal(["gold", "orb"], { default: "gold" }),
  max_price: F.int({ default: 0, ge: 0, le: 10 ** 12 }),
  below_avg_pct: F.float({ default: 0, ge: 0, le: 95 }),
  account_ids: F.list(F.int({ ge: 1 }), { default: [], maxLength: 8 }),
  qty_max: F.int({ default: 0, ge: 0, le: 1_000_000 }),
  budget_daily: F.int({ default: 0, ge: 0, le: 10 ** 13 }),
  poll_s: F.int({ default: 10, ge: 5, le: 600 }),
};

const m = msgs({
  escolhaItem: { pt: "escolha o item", en: "choose the item", es: "elige el objeto" },
  abaixoMedia: {
    pt: "\"abaixo da média\" só existe para itens",
    en: "\"below average\" only exists for items",
    es: "\"por debajo del promedio\" solo existe para objetos",
  },
  elementoInvalido: { pt: "elemento inválido", en: "invalid element", es: "elemento no válido" },
  definaPreco: {
    pt: "defina o preço máximo ou a porcentagem abaixo da média",
    en: "set the max price or the percentage below average",
    es: "define el precio máximo o el porcentaje por debajo del promedio",
  },
  escolhaConta: {
    pt: "escolha ao menos uma conta para comprar",
    en: "choose at least one account to buy with",
    es: "elige al menos una cuenta para comprar",
  },
  criterioInvalido: { pt: "critério inválido", en: "invalid criterion", es: "criterio no válido" },
  faixaInvalida: {
    pt: "faixa inválida: o mínimo passa do máximo",
    en: "invalid range: the minimum is above the maximum",
    es: "rango no válido: el mínimo supera el máximo",
  },
  especieInvalida: { pt: "espécie inválida", en: "invalid species", es: "especie no válida" },
  spriteIndisponivel: { pt: "sprite indisponível", en: "sprite unavailable", es: "sprite no disponible" },
  semSprite: { pt: "sem sprite", en: "no sprite", es: "sin sprite" },
  escolhaEspecie: { pt: "escolha a espécie", en: "choose the species", es: "elige la especie" },
  especieNaoEncontrada: {
    pt: "espécie não encontrada no catálogo do jogo",
    en: "species not found in the game catalog",
    es: "especie no encontrada en el catálogo del juego",
  },
  contaNaoEncontrada: {
    pt: "conta não encontrada (ou desligada)",
    en: "account not found (or turned off)",
    es: "cuenta no encontrada (o apagada)",
  },
  limiteRegras: { pt: "limite de {n} regras", en: "limit of {n} rules", es: "límite de {n} reglas" },
  regraNaoEncontrada: { pt: "regra não encontrada", en: "rule not found", es: "regla no encontrada" },
  trocarTipo: {
    pt: "não dá para trocar o tipo da regra",
    en: "you can't change the rule type",
    es: "no se puede cambiar el tipo de la regla",
  },
  sniperOn: { pt: "sniper LIGADO", en: "sniper ON", es: "sniper ACTIVADO" },
  sniperOff: { pt: "sniper DESLIGADO", en: "sniper OFF", es: "sniper DESACTIVADO" },
  contaOffline: { pt: "a conta escolhida está offline", en: "the chosen account is offline", es: "la cuenta elegida está desconectada" },
  compraManual: {
    pt: "compra manual #{id} ×{qty} a {price} ({moeda}): {status}",
    en: "manual buy #{id} ×{qty} at {price} ({moeda}): {status}",
    es: "compra manual #{id} ×{qty} a {price} ({moeda}): {status}",
  },
});

/** `RuleIn._check` (model_validator "after"): devolve a mensagem do ValueError ou null. */
export function ruleCheck(r: Dict): string | null {
  if (r.target === "item" && !r.item_id) return tx(m.escolhaItem);
  if (r.target === "pokemon" && r.below_avg_pct) return tx(m.abaixoMedia);
  if (!ELEMENTS.has(String(r.elemento).toUpperCase())) return tx(m.elementoInvalido);
  if (r.max_price <= 0 && r.below_avg_pct <= 0) return tx(m.definaPreco);
  if (r.kind === "snipe") {
    if (!r.account_ids.length) return tx(m.escolhaConta);
  }
  return null;
}

/** Valida o corpo (campos + regras entre campos). */
export function validateRule(input: unknown): Dict {
  const r = validate(input, RuleIn);
  const err = ruleCheck(r);
  if (err) throw new HttpError(422, [{ type: "value_error", loc: ["body"], msg: `Value error, ${err}`, input }]);
  return r;
}

/** `RuleIn.spec()`. */
export function ruleSpec(r: Dict): Dict {
  const d: Dict = {};
  for (const k of Object.keys(RuleIn)) if (k !== "kind" && k !== "enabled") d[k] = r[k];
  d.elemento = String(d.elemento).toUpperCase();
  d.busca = String(d.busca).trim();
  d.account_ids = r.kind === "snipe" ? [...new Set<number>(r.account_ids)] : [];
  return d;
}

export const FavIn: Schema = { item_id: F.int({ ge: 1 }), on: F.bool({ default: true }) };
export const SniperIn: Schema = { enabled: F.bool() };
export const BuyIn: Schema = {
  listing_id: F.int({ ge: 1 }),
  qty: F.int({ ge: 1, le: 1_000_000 }),
  price: F.int({ ge: 1 }), // preço unitário que o painel mostrou
  moeda: F.literal(["gold", "orb"]),
  account_id: F.int({ ge: 1 }),
};

const MOEDA = F.literal(["gold", "orb"], { default: "gold" });
const RANGE = (le: number) => opt(F.float({ ge: 0, le }));

/** Filtros da vitrine de Pokémon (os mesmos do jogo). Listas vão separadas por vírgula: `elementos=FIRE,WATER`. */
export const VitrineQuery: Schema = {
  moeda: MOEDA,
  ordem: F.literal(["recentes", "baratos", "caros"], { default: "baratos" }),
  busca: F.str({ default: "", maxLength: 40 }),
  elemento: F.str({ default: "" }),
  elementos: F.str({ default: "", maxLength: 200 }),
  tiposUnidos: F.bool({ default: true }),
  criterios: F.str({ default: "", maxLength: 120 }),
  pagina: F.int({ default: 0, ge: 0, le: 500 }),
  soShiny: F.bool({ default: false }),
  soP5: F.bool({ default: false }),
  soMega: F.bool({ default: false }),
  soLendario: F.bool({ default: false }),
  soTmElemental: F.bool({ default: false }),
  soTmAoe: F.bool({ default: false }),
  semOutland: F.bool({ default: false }),
  especieId: opt(F.int({ ge: 0, le: 99_999 })),
  ivMin: opt(F.int({ ge: 0, le: 100 })),
  nivelMin: RANGE(100_000), nivelMax: RANGE(100_000),
  potenciaMin: RANGE(5), potenciaMax: RANGE(5),
  qualidadeMin: RANGE(5), qualidadeMax: RANGE(5),
  notaMin: RANGE(10), notaMax: RANGE(10),
  precoMin: RANGE(1e13), precoMax: RANGE(1e13),
  ivHpMin: RANGE(32), ivHpMax: RANGE(32), ivAtkMin: RANGE(32), ivAtkMax: RANGE(32), ivDefMin: RANGE(32), ivDefMax: RANGE(32),
  ivSpAtkMin: RANGE(32), ivSpAtkMax: RANGE(32), ivSpDefMin: RANGE(32), ivSpDefMax: RANGE(32), ivSpdMin: RANGE(32), ivSpdMax: RANGE(32),
  account: opt(F.int()),
};

/** Query já validada → opções de `market.listar` (ou a mensagem de erro). */
export function vitrineParams(q: Dict): Dict | string {
  const elementos = [...String(q.elementos || "").split(","), q.elemento].map((e) => String(e || "").trim().toUpperCase()).filter(Boolean);
  if (elementos.some((e) => !ELEMENTS.has(e))) return tx(m.elementoInvalido);
  const criterios = String(q.criterios || "").split(",").map((c) => c.trim()).filter(Boolean);
  if (criterios.some((c) => !(CRITERIOS_LISTAR as readonly string[]).includes(c))) return tx(m.criterioInvalido);
  const out: Dict = {
    tipo: "pokemon", moeda: q.moeda, ordem: q.ordem, busca: q.busca.trim(), elementos: [...new Set(elementos)],
    tiposUnidos: q.tiposUnidos, criterios, pagina: q.pagina, soShiny: q.soShiny, soP5: q.soP5, soMega: q.soMega,
    soLendario: q.soLendario, soTmElemental: q.soTmElemental, soTmAoe: q.soTmAoe, semOutland: q.semOutland,
    especieId: q.especieId ?? 0, ivMin: q.ivMin ?? "",
  };
  for (const c of FAIXAS_LISTAR) out[c] = q[c] ?? "";
  for (const [lo, hi] of [["nivelMin", "nivelMax"], ["precoMin", "precoMax"], ["notaMin", "notaMax"]]) {
    if (out[lo] !== "" && out[hi] !== "" && out[lo] > out[hi]) return tx(m.faixaInvalida);
  }
  return out;
}

/** Entrada do Precificar: o Pokémon (espécie, nascimento, nível) e as marcações da tabela dos Shiny. */
export const PriceIn: Schema = {
  name: F.str({ default: "", maxLength: 80 }),
  speciesId: opt(F.int({ ge: 1, le: 99_999 })),
  shiny: F.bool({ default: false }),
  level: opt(F.int({ ge: 1, le: 100_000 })),
  potencia: opt(F.int({ ge: 1, le: 5 })),
  quality: opt(F.float({ ge: 0.5, le: 2 })),
  ivs: opt(F.dict(F.float({ ge: 1, le: 32 }))),
  iv: opt(F.int({ ge: 6, le: 192 })),
  nota: opt(F.float({ ge: 0, le: 10 })),
  nef: opt(F.float({ ge: 0, le: 10_000 })),
  meta: F.bool({ default: false }),
  raro: F.int({ default: 0, ge: 0, le: 10_000_000 }),
};

/** Candidato do "Vale a pena?" sem ficha: espécie, nível e nascimento. */
export const CandidateIn: Schema = {
  speciesId: opt(F.int({ ge: 1, le: 99_999 })),
  name: F.str({ default: "", maxLength: 80 }),
  level: F.int({ ge: 1, le: 100_000 }),
  potencia: F.int({ default: 1, ge: 1, le: 5 }),
  quality: opt(F.float({ ge: 0.5, le: 2 })),
  ivs: opt(F.dict(F.float({ ge: 1, le: 32 }))),
  iv: opt(F.int({ ge: 6, le: 192 })),
  shiny: F.bool({ default: false }),
};
const PERIOD = F.literal(["24h", "7d", "30d"], { default: "7d" });
const ACCOUNT = opt(F.int());

export function registerMarketRoutes(router: Router, manager: AccountManager, store: Store): MarketService {
  const svc: MarketService = manager.market;

  const fail = (e: MarketError): Res => json(409, { error: e.message });

  /** Executa e converte MarketError em 409 (o `except MarketError` de cada rota). */
  async function guarded<T>(p: () => Promise<T>): Promise<T | Res> {
    try {
      return await p();
    } catch (e) {
      if (e instanceof MarketError) return fail(e);
      throw e;
    }
  }

  function ruleView(r: Dict): Dict {
    const s = r.spec;
    return { id: r.id, kind: r.kind, enabled: r.enabled, spec: s, label: svc.describe(s),
      spentToday: store.ruleSpent(r.id, todayKey(undefined, store.reportTz())),
      lastFire: r.last_fire ? pyInt(r.last_fire * 1000) : null };
  }

  // ---------------------------------------------------------------- leitura
  router.get("/api/market/overview", (req) => {
    const q = validateQuery(req, { force: F.bool({ default: false }) });
    return guarded(() => svc.overview(q.force));
  });

  const _pokemonNames: Dict[] = [];

  /** Espécies (nome e id, sem repetir nome, em ordem alfabética), para a busca com sugestões e o sprite. */
  router.get("/api/market/pokemon-names", () => {
    if (!_pokemonNames.length) {
      const first = new Map<string, number>();
      const entries = sorted(Object.entries(POKEMON_NAMES).map(([k, v]) => [Number(k), v] as [number, string]), (kv) => kv[0]);
      for (const [sid, n] of entries) {
        if (n && !first.has(String(n))) first.set(String(n), pyInt(sid));
      }
      for (const [n, i] of sorted([...first], (kv) => kv[0].toLowerCase())) _pokemonNames.push({ name: n, id: i });
    }
    return { names: _pokemonNames };
  });

  router.get("/api/market/item", (req) => {
    const q = validateQuery(req, { itemId: F.int({ ge: 1 }), moeda: MOEDA, account: ACCOUNT });
    return guarded(() => svc.itemListings(q.itemId, q.moeda, q.account));
  });

  router.get("/api/market/vitrine", (req) => {
    const q = validateQuery(req, VitrineQuery);
    const params = vitrineParams(q);
    if (typeof params === "string") return json(422, { error: params });
    return guarded(() => svc.vitrine(params, q.account));
  });

  /** Histórico de vendas do servidor inteiro (global) ou da conta (vendas/compras). */
  router.get("/api/market/tape", async (req) => {
    const q = validateQuery(req, {
      mode: F.literal(["global", "vendas", "compras"], { default: "global" }),
      page: F.int({ default: 0, ge: 0, le: 500 }),
      tipo: F.literal(["", "item", "pokemon", "deposito", "saque"], { default: "" }),
      moeda: F.literal(["", "gold", "orb"], { default: "" }),
      itemId: opt(F.int({ ge: 1 })),
      busca: F.str({ default: "", maxLength: 40 }),
      elemento: F.str({ default: "" }),
      soShiny: F.bool({ default: false }),
      soP5: F.bool({ default: false }),
      ordem: F.str({ default: "", maxLength: 30 }),
      account: ACCOUNT,
    });
    if (!ELEMENTS.has(q.elemento.toUpperCase())) return json(422, { error: tx(m.elementoInvalido) });
    const f: Dict = {};
    if (q.tipo) f.tipo = q.tipo;
    if (q.moeda && q.tipo !== "deposito" && q.tipo !== "saque") f.moeda = q.moeda;
    if (q.tipo === "item" && q.itemId) f.itemId = q.itemId;
    if (q.tipo === "pokemon") {
      if (q.busca.trim()) f.busca = q.busca.trim();
      if (q.elemento) f.elemento = q.elemento.toUpperCase();
      if (q.soShiny) f.soShiny = 1;
      if (q.soP5) f.soP5 = 1;
      if (q.ordem) f.ordem = q.ordem;
    }
    const res = await guarded<Dict>(() => svc.history(q.mode, q.page, f, q.account));
    if (res instanceof Res) return res;
    for (const row of res.rows) {
      if (!(typeof row === "object" && row !== null && !Array.isArray(row))
          || ["pokemon", "deposito", "saque"].includes(row.tipo)) continue;
      row.itemIcon = row.itemId ? svc.itemInfo(pyInt(row.itemId)).icon : svc.iconByName(row.descricao ?? null);
    }
    return res;
  });

  /** Preço médio de venda por dia (vendas reais do servidor) e histórico local do menor preço. */
  router.get("/api/market/sales", async (req) => {
    const q = validateQuery(req, { itemId: F.int({ ge: 1 }), moeda: MOEDA, account: ACCOUNT });
    const series = await guarded(() => svc.salesSeries(q.itemId, q.moeda, 4, q.account));
    if (series instanceof Res) return series;
    const since = pyInt((now() - 30 * 86400) * 1000);
    return { itemId: q.itemId, moeda: q.moeda, sales: series, floor: store.priceHistory(q.itemId, since) };
  });

  const hub = new HubClient();

  async function hubOverview(moeda: string, period: string): Promise<Dict> {
    const days = marketStats.PERIODS[period]!;
    const nowMs = pyInt(now() * 1000);
    const prevDays = days * 2 <= marketHub.MAX_DAYS ? days * 2 : 0;
    const [res, prev] = await Promise.allSettled([hub.resumo(days), prevDays ? hub.resumo(prevDays) : Promise.resolve(null)]);
    if (res.status === "rejected") {
      const e = res.reason;
      throw e instanceof HubError ? e : new HubError(String(e?.message ?? e));
    }
    let names: Record<string, number>;
    try {
      names = await hub.names();
    } catch (e) {
      if (!(e instanceof HubError)) throw e;
      names = {}; // sem o índice de nomes, só os Pokémon já vistos pelo painel têm sprite
    }
    const p = prev.status === "fulfilled" && prev.value && typeof prev.value === "object" ? prev.value : null;
    return marketHub.normalize(res.value, p, moeda, period, days, marketStats.looks(store),
      (n) => svc.iconByName(n), nowMs, names, marketStats.looksBySpecies(store)) as Dict;
  }

  /**
   * Análise do mercado. 24 h vem do coletor do painel (por hora); 7 e 30 dias vêm do pokeidleguide.io,
   * que já guarda semanas de vendas, e o painel cai para os dados locais se o site estiver fora.
   */
  router.get("/api/market/stats", async (req) => {
    const q = validateQuery(req, { moeda: MOEDA, period: PERIOD });
    const { moeda, period } = q;
    const days = marketStats.PERIODS[period]!;
    let res: Dict | null = null;
    if (period !== "24h") {
      try {
        res = await hubOverview(moeda, period);
        const since = pyInt(now() * 1000) - days * 86_400_000;
        res.hours = marketStats.hoursOfDay(store, moeda, since);
        res.hoursFrom = marketStats.hoursFrom(store, since);
      } catch (e) {
        if (!(e instanceof HubError)) throw e;
        res = null;
        log.warn(`análise: ${e.message}; usando os dados locais`);
      }
    }
    if (res === null) {
      res = marketStats.overview(store, moeda, period) as Dict;
      res.hubDown = period !== "24h";
      for (const g of [...res.groups, ...res.up, ...res.down]) {
        if (g.kind === "item") g.icon = svc.iconByName(g.name);
      }
    }
    return res;
  });

  /** Sprite de uma espécie (folha de 3 quadros), baixada uma vez do pokeidleguide.io e guardada no painel. */
  router.get("/api/market/species-sprite/:species", async (req) => {
    const species = pathInt(req, "species");
    if (!(species >= 1 && species <= 99_999)) return json(422, { error: tx(m.especieInvalida) });
    let png: Buffer | null;
    try {
      png = await hub.sprite(species);
    } catch (e) {
      if (!(e instanceof HubError)) throw e;
      return json(503, { error: tx(m.spriteIndisponivel) });
    }
    if (png === null) return json(404, { error: tx(m.semSprite) });
    return new Res(200, png, { "content-type": "image/png", "cache-control": "private, max-age=604800, immutable" });
  });

  /** Preço ao longo do tempo de um item ou Pokémon (mediana e faixa do meio, por dia no site; por hora no 24 h). */
  router.get("/api/market/stats/detail", async (req) => {
    const q = validateQuery(req, {
      kind: F.literal(["item", "pokemon"]),
      name: F.str({ maxLength: 80 }),
      shiny: F.bool({ default: false }),
      moeda: MOEDA,
      period: PERIOD,
    });
    const { kind, name, shiny, moeda, period } = q;
    if (period !== "24h" && !shiny) {
      try {
        const pts = marketHub.normalizeSerie(await hub.serie(name, moeda, marketStats.PERIODS[period]!));
        if (pts && (pts as unknown[]).length) {
          return { kind, name, shiny: false, moeda, period, hourly: false, source: "hub", points: pts };
        }
      } catch (e) {
        if (!(e instanceof HubError)) throw e;
        log.debug(`série do site: ${e.message}`);
      }
    }
    const d = marketStats.detail(store, kind, name, shiny, moeda, period) as Dict;
    d.source = "local";
    return d;
  });

  router.get("/api/market/mine", (req) => {
    const q = validateQuery(req, { account: ACCOUNT });
    return guarded(() => svc.mine(q.account));
  });

  router.get("/api/market/wallet", (req) => {
    const q = validateQuery(req, { account: ACCOUNT });
    return guarded(() => svc.wallet(q.account));
  });

  /** Preço estimado dos itens e dos shiny (em Gemas) e US$ por Gema, para o valor do inventário. */
  router.get("/api/market/valuation", () => guarded(() => svc.valuation()));

  /**
   * Precificar: Shiny pela tabela da staff (Gemas); não shiny pelas vendas parecidas dos últimos 30 dias
   * (arquivo por espécie do pokeidleguide.io, com cache de 6 h).
   */
  router.post("/api/market/price", async (req) => {
    const b = validateBody(req, PriceIn);
    const species = await speciesMap();
    const esp = findSpecies({ speciesId: b.speciesId, nome: b.name }, species);
    const name = String(esp?.name ?? b.name).trim();
    if (!name) return json(422, { error: tx(m.escolhaEspecie) });
    let file: unknown = null;
    let hubError: string | null = null;
    if (!b.shiny) {
      try {
        file = await hub.precos(name);
      } catch (e) {
        if (!(e instanceof HubError)) throw e;
        hubError = e.message;
      }
    }
    return { ...priceQuote(b, esp, species, file, pyInt(now() * 1000)), name, hubError };
  });

  /** Ficha mínima de um candidato (stats no nível pedido) para a simulação do "Vale a pena?". */
  router.post("/api/market/vale/candidate", async (req) => {
    const b = validateBody(req, CandidateIn);
    const esp = findSpecies({ speciesId: b.speciesId, nome: b.name }, await speciesMap());
    if (esp === null) return json(404, { error: tx(m.especieNaoEncontrada) });
    return fichaCandidato(esp, { ivs: b.ivs, iv: b.iv, qualidade: b.quality, potencia: b.potencia, shiny: b.shiny }, b.level);
  });

  router.get("/api/market/log", () => ({ log: store.marketLog(100) }));

  // ---------------------------------------------------------------- favoritos
  router.get("/api/market/favs", () => ({ favs: store.marketFavs() }));

  router.post("/api/market/favs", (req) => {
    const body = validateBody(req, FavIn);
    store.setMarketFav(body.item_id, body.on);
    return { favs: store.marketFavs() };
  });

  // ---------------------------------------------------------------- regras
  router.get("/api/market/rules", () => ({
    rules: store.listRules().map((x: Dict) => ruleView(x)),
    sniperEnabled: store.getSetting("sniper_enabled") === "1",
  }));

  function _checkAccount(body: Dict): Res | null {
    if (body.kind === "snipe" && (body.account_ids as number[]).some((i) => manager.get(i) == null)) {
      return json(422, { error: tx(m.contaNaoEncontrada) });
    }
    return null;
  }

  const ruleBody = (req: { body: unknown }): Dict => {
    if (req.body === undefined || req.body === null || req.body === "") {
      throw new HttpError(422, [{ type: "missing", loc: ["body"], msg: "Field required", input: null }]);
    }
    return validateRule(req.body);
  };

  router.post("/api/market/rules", (req) => {
    const body = ruleBody(req);
    if (store.listRules().length >= MAX_RULES) return json(409, { error: tx(m.limiteRegras, { n: MAX_RULES }) });
    const bad = _checkAccount(body);
    if (bad) return bad;
    const rid = store.addRule(body.kind, ruleSpec(body), body.enabled);
    return ruleView(store.getRule(rid)!);
  });

  router.put("/api/market/rules/:rule_id", (req) => {
    const ruleId = pathInt(req, "rule_id");
    const body = ruleBody(req);
    const cur = store.getRule(ruleId);
    if (cur == null) return json(404, { error: tx(m.regraNaoEncontrada) });
    if (body.kind !== cur.kind) return json(422, { error: tx(m.trocarTipo) });
    const bad = _checkAccount(body);
    if (bad) return bad;
    store.updateRule(ruleId, { spec: ruleSpec(body), enabled: body.enabled });
    return ruleView(store.getRule(ruleId)!);
  });

  router.post("/api/market/rules/:rule_id/toggle", (req) => {
    const ruleId = pathInt(req, "rule_id");
    const cur = store.getRule(ruleId);
    if (cur == null) return json(404, { error: tx(m.regraNaoEncontrada) });
    store.updateRule(ruleId, { enabled: !cur.enabled });
    return ruleView(store.getRule(ruleId)!);
  });

  router.delete("/api/market/rules/:rule_id", (req) => {
    const ruleId = pathInt(req, "rule_id");
    store.deleteRule(ruleId);
    return { ok: true };
  });

  // ---------------------------------------------------------------- sniper
  /** Chave geral das compras automáticas (padrão: desligada). */
  router.put("/api/market/sniper", (req) => {
    const body = validateBody(req, SniperIn);
    store.setSetting("sniper_enabled", body.enabled ? "1" : "0");
    store.addMarketLog(null, null, "sniper", tx(body.enabled ? m.sniperOn : m.sniperOff));
    return { sniperEnabled: body.enabled };
  });

  /** Compra manual de um anúncio, pelo painel (o painel confirma com o usuário antes). */
  router.post("/api/market/buy", async (req) => {
    const body = validateBody(req, BuyIn);
    const c = svc.pick(body.account_id);
    if (c == null) return json(409, { error: tx(m.contaOffline) });
    let res: Dict;
    try {
      res = await c.market.comprar(body.listing_id, body.qty, body.price, body.moeda);
    } catch (e) {
      if (e instanceof MarketError) return fail(e);
      throw e;
    }
    store.addMarketLog(body.account_id, null, res.status,
      tx(m.compraManual, { id: body.listing_id, qty: body.qty, price: body.price, moeda: body.moeda, status: res.status }));
    return res;
  });

  return svc;
}
