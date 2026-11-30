/**
 * Ações do painel sobre as contas: trocar de hunt, trocar poção/bola e o catálogo do mapa.
 *
 * Tudo exige o cofre destrancado (middleware do Auth).
 * Os comandos usam só frames já confirmados do protocolo: `hunt.select` (docs/02) e `auto.set` (docs/04).
 */
import {
  createLogger, floorDiv, httpRequest, isDict, isInt, json, monotonic, msgs, now, pyInt, pyRound, sleep, tx,
  type Dict, type Router,
} from "@tavern/core";
import { State, type AccountConnection } from "../connection.ts";
import { BALL_NAMES, POKEMON_NAMES } from "../data/game-data.ts";
import type { AccountManager } from "../manager.ts";
import { BUYABLE_BALL_IDS, KNOWN_POTION_IDS, KNOWN_REVIVE_IDS } from "../shop.ts";
import { lookOf } from "../sprite-outfit.ts";
import type { Store } from "../store.ts";
import { _automationSnapshot, _collectionIds, _normalizeAutoColecao } from "../telemetry.ts";
import { XP_SHARE_HELD_ID } from "../features.ts";
import { F, fieldsSet, opt, pathInt, validateBody, validateQuery } from "./validate.ts";

const log = createLogger("actions_api");

export const SITE = "https://pokeidle.io";
/**
 * Tempos de confirmação (mutáveis: os testes encurtam).
 * HUNT_CONFIRM_TIMEOUT_S: o jogo confirma a troca com batalha.ev[].k == "hunt".
 * PASS_CLAIM_TIMEOUT_S: o jogo confirma o resgate do passe com {"t": "passe", "resgate": ...}.
 */
export const _tun = { HUNT_CONFIRM_TIMEOUT_S: 6.0, PASS_CLAIM_TIMEOUT_S: 6.0 };

// ----------------------------------------------------------------- modelos
const FORCE = ["rope", "forfeit"] as const;
const KINDS = ["ball", "potion", "revive"] as const;

export const HuntIn = { slug: F.str() };
export const OutlandTierIn = { tier: F.int() };
export const EquipIn = { kind: F.literal(KINDS), id: F.int() };
export const PauseIn = { paused: opt(F.bool()), force: opt(F.literal(FORCE)) };
export const FarmPauseIn = { paused: opt(F.bool()), force: opt(F.literal(FORCE)) };
export const CenterIn = { force: opt(F.literal(FORCE)) };
export const BulkPauseIn = { paused: F.bool() };
export const BulkEquipIn = { kind: F.literal(KINDS), id: F.int() };
export const BulkHuntIn = { slug: F.str() };
export const ActivePokemonIn = { pokemonId: F.int() };
export const TeamMoveIn = { pokemonId: F.int(), slot: opt(F.int()) };
export const TeamSwapIn = { outId: F.int(), inId: F.int() };
export const SellPokemonIn = { pokemonId: F.int() };
/** Tamanho máximo da equipe no jogo (MAX_EQUIPE do cliente). */
export const TEAM_SIZE = 5;
export const CollectionMoveIn = { pokemonId: F.int(), to: F.literal(["colecao", "depot"]) };
export const AutoColecaoIn = { regra: F.dict() };
export const AutomationPatchIn = {
  autoCatch: opt(F.bool()),
  autoPotion: opt(F.bool()),
  potionThreshold: opt(F.int()),
  potionQty: opt(F.int()),
  autoBallRestock: opt(F.bool()),
  ballThreshold: opt(F.int()),
  ballQty: opt(F.int()),
  autoReviveRestock: opt(F.bool()),
  reviveId: opt(F.int()),
  reviveThreshold: opt(F.int()),
  reviveQty: opt(F.int()),
  autoPotionFallback: opt(F.bool()),
  autoCenter: opt(F.bool()),
  autoCenterHpPct: opt(F.int()),
  goldReserve: opt(F.int()),
  huntSlug: opt(F.str()),
  autoBestHunt: opt(F.bool()),
  autoBestHuntRegion: opt(F.str()),
  autoBestHuntPriority: opt(F.str()),
  autoBestHuntSlug: opt(F.str()),
  autoPassClaim: opt(F.bool()),
  gameAutoPotion: opt(F.bool()),
  gameAutoRevive: opt(F.bool()),
  autoVoltarHunt: opt(F.bool()),
  hpLimiarPct: opt(F.int()),
  pvpAuto: opt(F.bool()),
};

/** dict.get(k, default): o default só vale quando a chave não existe (None explícito continua None). */
const get = (d: Dict, k: string, def: unknown = null): any => (k in d ? d[k] : def);
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
/** hunt_slug → huntSlug (campos do AccountConfig). */
const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
/** `int(x)` tolerante: null/inválido → null. */
function intOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  try {
    return pyInt(typeof v === "number" ? v : String(v));
  } catch {
    return null;
  }
}
/** `except RuntimeError`: erros "de negócio" da conexão (não bugs de tipo/referência). */
const isRuntimeError = (e: unknown): e is Error =>
  e instanceof Error && !(e instanceof TypeError) && !(e instanceof ReferenceError) && !(e instanceof SyntaxError);

export function huntCatalog(conn: AccountConnection): Dict[] {
  /** `welcome.hunts` da conta, só com os campos que o mapa usa. */
  const out: Dict[] = [];
  for (const h of conn.hunts as unknown[]) {
    if (!isDict(h) || !h.slug) continue;
    out.push({
      slug: h.slug, nome: h.nome || h.slug, area: h.area || "kanto",
      nivel: h.nivel || 0, regiao: h.regiao ?? null, pixel: h.pixel ?? null,
      looktype: h.looktype ?? null, totalSpawns: h.totalSpawns || 0,
      especies: ((h.especies || []) as unknown[]).filter(isDict)
        .map((e) => ({ pokeId: e.pokeId ?? null, nome: e.nome ?? null, pontos: get(e, "pontos", 0) })),
    });
  }
  return out;
}

// Variantes Outland (#2001+): o nome é "<prefixo> <espécie base>" e elas herdam o sprite da base.
export const OUTLAND_MIN = 2001;
export const OUTLAND_MAX = 2059;
export const OUTLAND_LEGACY_MIN = 10501; // faixa antiga do espelho: normaliza para 2001+
export const OUTLAND_LEGACY_MAX = 10548;
export const ORRE_MIN = 13000; // clones de Orre (#13000 + dex): sprite do nacional
export const ORRE_MAX = 14000;
export const OUTLAND_PREFIXES = [
  "Brave ", "Tribal ", "Ancient ", "War ", "Furious ", "Charged ", "Magnetic ", "Evil ", "Freezing ", "Psy ",
  "Heavy ", "Milch-", "Roll ", "Hard ", "Brute ", "Enraged ", "Dark ", "Trickmaster ", "Banshee ",
  "Taekwondo ", "Enigmatic ", "Magma ", "Toxic ",
] as const;
export const CATALOG_FILES = ["creatures.json", "creatures-novos.json", "creatures-outland-novos.json", "creatures-formas.json"] as const;

/**
 * Junta os arquivos de espécies do jogo como o cliente oficial faz: lista única, normaliza o Outland antigo,
 * aplica os looktypes do lab e faz Orre e Outland herdarem o sprite da espécie base. Devolve as espécies completas.
 */
export function mergeCreatures(parts: (Dict | null)[], lab: Dict | null = null): Dict[] {
  let creatures: Dict[] = [];
  for (const p of parts) {
    for (const c of ((p || {}).creatures || []) as unknown[]) {
      if (isDict(c) && c.pokeId !== null && c.pokeId !== undefined) creatures.push(c);
    }
  }
  creatures = creatures.map((c) => ({ ...c }));
  for (const c of creatures) {
    const pid = pyInt(c.pokeId);
    if (OUTLAND_LEGACY_MIN <= pid && pid < OUTLAND_LEGACY_MAX) c.pokeId = pid - (OUTLAND_LEGACY_MIN - OUTLAND_MIN);
  }
  const byId = new Map<number, Dict>();
  for (const c of creatures) {
    const pid = pyInt(c.pokeId);
    if (!byId.has(pid)) byId.set(pid, c);
  }
  for (const patch of ((lab || {}).patches || []) as Dict[]) {
    const c = isInt(patch?.pokeId) ? byId.get(patch.pokeId) : undefined;
    if (c !== undefined && patch.looktype) c.looktype = patch.looktype;
  }
  const byName = new Map<string, Dict>();
  for (const c of creatures) if (pyInt(c.pokeId) <= 1025) byName.set(String(get(c, "name", "")).toLowerCase(), c);
  for (const c of creatures) {
    const pid = pyInt(c.pokeId);
    let base: Dict | undefined;
    if (ORRE_MIN <= pid && pid < ORRE_MAX) {
      base = byId.get(pid - ORRE_MIN);
    } else if (OUTLAND_MIN <= pid && pid < OUTLAND_MAX) {
      let name = String(get(c, "name", "")).trim();
      for (const pre of OUTLAND_PREFIXES) {
        if (name.startsWith(pre)) {
          name = name.slice(pre.length);
          break;
        }
      }
      base = byName.get(name.toLowerCase());
    }
    if (base !== undefined && (base.looktype || 0) > 1) c.looktype = base.looktype;
  }
  return creatures;
}

/** O mesmo catálogo, no formato compacto que o navegador baixa. */
export function mergeCatalog(parts: (Dict | null)[], lab: Dict | null = null): Dict {
  return compactCreatures({ creatures: mergeCreatures(parts, lab) });
}

export const CATALOG_TTL_S = 3600;
export const _catalog: { exp?: number; compact?: Dict; full?: Map<number, Dict> } = {};

/**
 * Baixa (cache de 1 h) os arquivos de espécies do jogo. Devolve {compact: {...}, full: pokeId → espécie}
 * ou null se o site não respondeu e não há cópia anterior.
 */
export async function loadCatalog(): Promise<typeof _catalog | null> {
  if ((_catalog.exp ?? 0) > now()) return _catalog;
  const fetchOne = async (name: string): Promise<Dict | null> => {
    try {
      const r = await httpRequest(`${SITE}/assets/${name}`, { timeout: 30 });
      return r.status === 200 ? r.json() : null;
    } catch {
      return null; // arquivo opcional: o catálogo fica só com o que veio
    }
  };
  const all = await Promise.all([...CATALOG_FILES, "creatures-sprites-lab.json"].map(fetchOne));
  const lab = all.pop() ?? null;
  const parts = all;
  if (!parts[0]) return _catalog.compact ? _catalog : null;
  const full = mergeCreatures(parts, lab);
  Object.assign(_catalog, {
    exp: now() + CATALOG_TTL_S,
    compact: compactCreatures({ creatures: full }),
    full: new Map(full.map((c) => [pyInt(c.pokeId), c])),
  });
  return _catalog;
}

/** creatures.json do jogo → {pokeId: {n: nome, t: [tipos], l: [nomes de loot], lk: looktype}} (leve para o navegador). */
export function compactCreatures(raw: Dict): Dict {
  const out: Dict = {};
  for (const c of (get(raw, "creatures", []) || []) as unknown[]) {
    if (!isDict(c) || c.pokeId === null || c.pokeId === undefined) continue;
    const types = [c.type1, c.type2].filter((t) => t);
    const loot = ((c.loot || []) as unknown[]).filter((l): l is Dict => isDict(l) && !!l.name).map((l) => l.name);
    out[String(c.pokeId)] = { n: c.name ?? null, t: types, l: loot, lk: c.looktype ?? null };
  }
  return out;
}

const m = msgs({
  semConta: { pt: "conta não encontrada ou desligada", en: "account not found or turned off", es: "cuenta no encontrada o apagada" },
  offline: { pt: "A conta está offline.", en: "The account is offline.", es: "La cuenta está desconectada." },
  semDados: {
    pt: "não consegui baixar os dados do jogo",
    en: "couldn't download the game data",
    es: "no pude descargar los datos del juego",
  },
  huntDesconhecida: { pt: "Hunt desconhecida para esta conta.", en: "Unknown hunt for this account.", es: "Hunt desconocida para esta cuenta." },
  outlandDesconhecido: { pt: "Nível de Outland desconhecido.", en: "Unknown Outland level.", es: "Nivel de Outland desconocido." },
  outlandNivel: {
    pt: "{rotulo} pede nível {nivel} de treinador.",
    en: "{rotulo} requires trainer level {nivel}.",
    es: "{rotulo} requiere nivel {nivel} de entrenador.",
  },
  passeNivel: {
    pt: "O Passe de Batalha libera no nível 10 de treinador.",
    en: "The Battle Pass unlocks at trainer level 10.",
    es: "El Pase de Batalla se desbloquea en el nivel 10 de entrenador.",
  },
  passeResgatado: {
    pt: "O dia de hoje já foi resgatado. O próximo libera à meia-noite de Brasília.",
    en: "Today's reward was already claimed. The next one unlocks at midnight Brasília time.",
    es: "El día de hoy ya fue reclamado. El próximo se desbloquea a medianoche, hora de Brasilia.",
  },
  semFicha: {
    pt: "A conta não tem um Pokémon equipado com ficha completa.",
    en: "The account has no equipped Pokémon with a full sheet.",
    es: "La cuenta no tiene un Pokémon equipado con ficha completa.",
  },
  itemInvalido: { pt: "Item inválido.", en: "Invalid item.", es: "Objeto no válido." },
  selvagem: { pt: "Selvagem #{n}", en: "Wild #{n}", es: "Salvaje #{n}" },
  offlineAgora: { pt: "conta offline no momento", en: "account offline right now", es: "cuenta desconectada en este momento" },
  semRope: {
    pt: "A conta não tem Escape Rope na mochila.",
    en: "The account has no Escape Rope in the bag.",
    es: "La cuenta no tiene Escape Rope en la mochila.",
  },
  emCombate: {
    pt: "Em combate — aguarde {s}s para ir ao Centro.",
    en: "In combat — wait {s}s to go to the Center.",
    es: "En combate — espera {s}s para ir al Centro.",
  },
  pkNaoEncontrado: { pt: "Pokémon não encontrado nesta conta.", en: "Pokémon not found on this account.", es: "Pokémon no encontrado en esta cuenta." },
  foraEquipeAtiva: { pt: "Esse Pokémon não está na equipe ativa.", en: "This Pokémon isn't in the active team.", es: "Este Pokémon no está en el equipo activo." },
  foraEquipe: { pt: "Esse Pokémon não está na equipe.", en: "This Pokémon isn't in the team.", es: "Este Pokémon no está en el equipo." },
  equipeMinima: {
    pt: "A equipe precisa de pelo menos um Pokémon.",
    en: "The team needs at least one Pokémon.",
    es: "El equipo necesita al menos un Pokémon.",
  },
  slotInvalido: { pt: "Slot inválido (0 a {max}).", en: "Invalid slot (0 to {max}).", es: "Slot no válido (0 a {max})." },
  slotOcupado: { pt: "Esse slot está ocupado: use a troca.", en: "This slot is taken: use swap.", es: "Este slot está ocupado: usa el intercambio." },
  saiForaEquipe: {
    pt: "O Pokémon que sai não está na equipe.",
    en: "The Pokémon leaving isn't in the team.",
    es: "El Pokémon que sale no está en el equipo.",
  },
  entraNaEquipe: {
    pt: "O Pokémon que entra já está na equipe.",
    en: "The Pokémon joining is already in the team.",
    es: "El Pokémon que entra ya está en el equipo.",
  },
  naoTirou: {
    pt: "O jogo não tirou o Pokémon da equipe (ele pode ser o único ou estar em combate).",
    en: "The game didn't remove the Pokémon from the team (it may be the only one or in combat).",
    es: "El juego no quitó el Pokémon del equipo (puede ser el único o estar en combate).",
  },
  tireDaEquipe: {
    pt: "Tire o Pokémon da equipe antes de vender.",
    en: "Remove the Pokémon from the team before selling.",
    es: "Quita el Pokémon del equipo antes de vender.",
  },
  inicial: { pt: "O inicial não pode ser vendido.", en: "The starter can't be sold.", es: "El inicial no se puede vender." },
  colecao: {
    pt: "Pokémon da Coleção: mova para o Depot antes de vender.",
    en: "Collection Pokémon: move it to the Depot before selling.",
    es: "Pokémon de la Colección: muévelo al Depot antes de vender.",
  },
  expShare: { pt: "Tire o Exp. Share antes de vender.", en: "Remove the Exp. Share before selling.", es: "Quita el Exp. Share antes de vender." },
  reviveInvalido: {
    pt: "ID de Revive inválido (use 205 Revive ou 206 Max Revive).",
    en: "Invalid Revive ID (use 205 Revive or 206 Max Revive).",
    es: "ID de Revive no válido (usa 205 Revive o 206 Max Revive).",
  },
  offlineCura: {
    pt: "conta offline para alterar a cura automática do jogo",
    en: "account offline, can't change the game's auto heal",
    es: "cuenta desconectada para cambiar la curación automática del juego",
  },
  bola: { pt: "Bola #{n}", en: "Ball #{n}", es: "Ball #{n}" },
  itemDesconhecido: { pt: "item desconhecido", en: "unknown item", es: "objeto desconocido" },
});

const NOT_FOUND = () => json(404, { error: tx(m.semConta) });
const OFFLINE = () => json(409, { error: tx(m.offline) });

export function registerActionRoutes(router: Router, manager: AccountManager, store: Store): void {
  /**
   * Troca manual (Mapa / Em massa) vira a hunt fixa da conta.
   *
   * Sem isso o Auto-Hunt (ou a hunt fixa antiga) desfazia a troca em até 20 s, sem avisar.
   * Devolve true quando o Auto-Hunt foi desligado por causa da troca.
   */
  const pinManualHunt = (conn: AccountConnection, slug: string): boolean => {
    const wasAuto = !!conn.acc.autoBestHunt;
    if (!wasAuto && !conn.acc.huntSlug) return false; // modo manual: nada a reverter
    if (!wasAuto && conn.acc.huntSlug === slug) return false;
    conn.acc = { ...conn.acc, huntSlug: slug, autoBestHunt: false };
    store.updateAccount(conn.acc.index, { options: { hunt_slug: slug, auto_best_hunt: false } });
    return wasAuto;
  };

  const connOf = (accId: number): AccountConnection | null => manager.get(accId) ?? null;
  const huntSlugs = (conn: AccountConnection) =>
    new Set((conn.hunts as unknown[]).filter(isDict).map((h) => h.slug));

  router.get("/api/hunts", (req) => {
    const q = validateQuery(req, { account: opt(F.str()) });
    const conns = manager.connections();
    let pick = q.account ? conns.find((c: AccountConnection) => `acc${c.acc.index}` === q.account) : undefined;
    pick = pick || conns.find((c: AccountConnection) => c.hunts.length > 0);
    if (!pick) return { account: null, level: 0, current: null, hunts: [] };
    const s = pick.hunt.session;
    return {
      account: `acc${pick.acc.index}`, level: pick.estado.level || 0,
      current: s ? s.slug : (pick.estado.huntSlug ?? null), hunts: huntCatalog(pick),
      outland: { tiers: pick.outlandTiers, tier: pick.outlandTier().tier },
    };
  });

  router.get("/api/creatures", async () => {
    /** creatures.json do jogo (tipos e loot), com cache de 1h: o site não envia CORS. */
    const cat = await loadCatalog();
    if (cat === null) return json(502, { error: tx(m.semDados) });
    return json(200, cat.compact, { "cache-control": "max-age=3600" });
  });

  router.post("/api/accounts/:acc_id/hunt", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, HuntIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    if (!huntSlugs(conn).has(body.slug)) return json(400, { error: tx(m.huntDesconhecida) });
    const autoOff = pinManualHunt(conn, body.slug);
    // Em combate o jogo recusa a troca: entra na fila e o bot troca sozinho quando a trava acabar.
    const wait = conn.combatLockMs();
    if (wait > 0) {
      conn.queueHunt(body.slug);
      return { ok: true, confirmed: false, queued: true, waitMs: wait, slug: body.slug, autoHuntOff: autoOff };
    }
    conn.queueHunt(null); // um pedido novo sem trava substitui qualquer fila antiga
    await conn.hunt.selectHunt(body.slug);
    // O envio não prova nada: quem confirma é o evento `hunt` do jogo (recusa em combate/nível não responde).
    for (let i = 0; i < Math.trunc(_tun.HUNT_CONFIRM_TIMEOUT_S / 0.25); i++) {
      await sleep(0.25);
      const s = conn.hunt.session;
      if (s !== null && s.slug === body.slug) return { ok: true, confirmed: true, slug: body.slug, autoHuntOff: autoOff };
    }
    return { ok: true, confirmed: false, slug: body.slug, autoHuntOff: autoOff };
  });

  router.post("/api/accounts/:acc_id/outland-tier", async (req) => {
    /** Troca o nível de Outland da conta (como o seletor do mapa do jogo). */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, OutlandTierIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    const tier = (conn.outlandTiers as Dict[]).find((t) => t.tier === body.tier);
    if (!tier) return json(400, { error: tx(m.outlandDesconhecido) });
    const level = conn.estado.level || 0;
    if (level < tier.nivel) return json(400, { error: tx(m.outlandNivel, { rotulo: tier.rotulo, nivel: tier.nivel }) });
    await conn.hunt.selectOutlandTier(tier.tier);
    for (let i = 0; i < Math.trunc(_tun.HUNT_CONFIRM_TIMEOUT_S / 0.25); i++) { // quem confirma é o `estado.outlandTier` do jogo
      await sleep(0.25);
      if (conn.outlandTier().tier === tier.tier && conn.estado.outlandTier === tier.tier) {
        return { ok: true, confirmed: true, tier: tier.tier };
      }
    }
    return { ok: true, confirmed: false, tier: tier.tier };
  });

  router.post("/api/accounts/:acc_id/pass/claim", async (req) => {
    /** Resgata o dia do Passe de Batalha da conta (o mesmo botão do jogo). */
    const accId = pathInt(req, "acc_id");
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    const why = conn.passStatus();
    if (why === "nivel") return json(400, { error: tx(m.passeNivel) });
    if (why === "ja_resgatado") {
      return json(409, { error: tx(m.passeResgatado) });
    }
    const seq = conn.passClaimSeq;
    await conn.claimPass();
    for (let i = 0; i < Math.trunc(_tun.PASS_CLAIM_TIMEOUT_S / 0.25); i++) { // quem confirma é a resposta `passe.resgate` do jogo
      await sleep(0.25);
      if (conn.passClaimSeq !== seq) return { ok: true, confirmed: true, claim: conn.passClaim };
    }
    return { ok: true, confirmed: false, claim: null };
  });

  router.delete("/api/accounts/:acc_id/hunt/queue", (req) => {
    const conn = connOf(pathInt(req, "acc_id"));
    if (!conn) return NOT_FOUND();
    conn.queueHunt(null);
    return { ok: true };
  });

  router.get("/api/accounts/:acc_id/sheet", (req) => {
    /** Ficha do Pokémon equipado (o que a calculadora de hunt precisa), direto do estado do jogo. */
    const conn = connOf(pathInt(req, "acc_id"));
    if (!conn) return NOT_FOUND();
    const pk = conn.hunt.activePokemon();
    if (!pk || !isDict(pk.stats) || !isDict(pk.ivs)) {
      return json(409, { error: tx(m.semFicha) });
    }
    const est = conn.estado;
    const level = pyInt(est.level || 1);
    const auto = est.automation || {};
    const loja = est.loja || {};
    const dia = est.diaSazonal || {};
    const alvoAtrasados = pyInt(loja.alvoAtrasados || 0);
    const ballIds = ((auto.ballIds || []) as unknown[]).filter(isInt);
    const ballId = ballIds.length ? ballIds[0] : conn.acc.ballId;
    return {
      id: pk.id ?? null, speciesId: pk.speciesId ?? null, nome: pk.nome ?? null, looktype: pk.looktype ?? null,
      level: pk.level || 1, shiny: !!pk.shiny, quality: pk.quality ?? null,
      potencia: pk.potencia || 1, stats: pk.stats, ivs: pk.ivs,
      refino: isDict(pk.refino) ? pk.refino : {},
      tmAoe: !!pk.tmAoe,
      trainerLevel: level,
      tipoDoDia: isDict(dia) ? (dia.tipo ?? null) : null,
      escudo: alvoAtrasados > 0 && level < alvoAtrasados,
      ballId,
      comPocao: !!get(auto, "autoPotion", true),
    };
  });

  router.post("/api/session/reset", (req) => {
    /** Zera a sessão (tempo e itens coletados) de uma conta ou de todas as ligadas. */
    const q = validateQuery(req, { account: opt(F.int()) });
    const targets = manager.connections().filter((c: AccountConnection) => q.account === null || q.account === c.acc.index);
    if (!targets.length) return NOT_FOUND();
    for (const c of targets as AccountConnection[]) c.resetSession();
    return { ok: true, reset: targets.map((c: AccountConnection) => `acc${c.acc.index}`) };
  });

  router.post("/api/accounts/:acc_id/equip", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, EquipIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    const isBall = body.kind === "ball";
    const isRevive = body.kind === "revive";
    const valid = isBall ? Object.hasOwn(BALL_NAMES, body.id) : (isRevive ? KNOWN_REVIVE_IDS : KNOWN_POTION_IDS).has(body.id);
    if (!valid) return json(400, { error: tx(m.itemInvalido) });
    const autoField = isBall ? "ballIds" : (isRevive ? "reviveIds" : "potionIds");
    await conn.setAutomation({ [autoField]: [body.id] });
    // A escolha vira o alvo da reposição automática (e sobrevive a reinícios).
    const field = isBall ? "ball_id" : (isRevive ? "revive_id" : "potion_id");
    store.updateAccount(accId, { options: { [field]: body.id } });
    conn.acc = { ...conn.acc, [camel(field)]: body.id };
    const bucket = isBall ? "balls" : "items";
    const stock = pyInt((conn.estado[bucket] || {})[String(body.id)] || 0);
    const threshold = isBall ? conn.acc.ballRestockThreshold
      : (isRevive ? conn.acc.reviveRestockThreshold : conn.acc.potionRestockThreshold);
    const enabled = isBall ? conn.acc.autoBallRestock : (isRevive ? conn.acc.autoReviveRestock : conn.acc.autoPotion);
    const buyable = isBall ? BUYABLE_BALL_IDS.has(body.id) : true;
    const willBuy = !!(enabled && buyable && stock < threshold);
    if (willBuy) await conn.restockNow(isBall ? "ball" : "item");
    return { ok: true, stock, willBuy, restockEnabled: enabled, buyable };
  });

  router.post("/api/accounts/:acc_id/pause", async (req) => {
    /** Pausa ou retoma manualmente uma conta sem removê-la do Dashboard. */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, PauseIn, { optional: true });
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    const target = body === null || body.paused === null ? !conn.manualPaused : !!body.paused;
    const force = body !== null ? body.force : null;
    try {
      await conn.setManualPause(target, { force });
    } catch (e) {
      if (!isRuntimeError(e)) throw e;
      return json(409, { error: e.message });
    }
    return { ok: true, paused: conn.manualPaused, state: conn.state };
  });

  router.get("/api/accounts/:acc_id/live", (req) => {
    /** Visão Ao Vivo (Modo Live) da conta em tempo real: Pokémon ativo, slots do campo de batalha e feed. */
    const conn = connOf(pathInt(req, "acc_id"));
    if (!conn) return NOT_FOUND();

    conn.hunt._pruneLiveSlots();
    const s = conn.hunt.session;
    const slug: string | null = s ? s.slug : (conn.estado.huntSlug ?? null);
    const huntObj = (conn.hunts as unknown[]).find((h): h is Dict => isDict(h) && h.slug === slug) ?? null;
    // Mapa de nome -> pokeId para enriquecer os slots selvagens com o sprite da espécie
    const nameToPid = new Map<string, number>();
    for (const [pid, pname] of Object.entries(POKEMON_NAMES)) {
      if (pname && !nameToPid.has(String(pname).toLowerCase())) nameToPid.set(String(pname).toLowerCase(), pyInt(pid));
    }
    for (const h of conn.hunts as unknown[]) {
      if (!isDict(h)) continue;
      for (const e of (h.especies || []) as unknown[]) {
        if (isDict(e) && e.nome && e.pokeId) nameToPid.set(String(e.nome).toLowerCase(), pyInt(e.pokeId));
      }
    }
    const cat = _catalog.full ?? new Map<number, Dict>();

    const lookFor = (pid: number | null, rawLook: number | null = null): number | null => {
      if (rawLook && rawLook > 1) return rawLook;
      if (pid && cat.has(pid) && (cat.get(pid)!.looktype || 0) > 1) return cat.get(pid)!.looktype;
      if (pid && pid >= 1 && pid <= 1025) return 60000 + pid;
      return rawLook;
    };

    const nowMono = monotonic();
    const liveSlots = conn.hunt.liveSlots as Record<number, Dict>;
    const slots: Dict[] = [];
    for (const slotId of Object.keys(liveSlots).map(Number).sort((a, b) => a - b)) {
      const rawS = liveSlots[slotId]!;
      const sname = String(rawS.name || "").trim();
      const pid = rawS.pokeId || (sname ? (nameToPid.get(sname.toLowerCase()) ?? null) : null);
      const pidInt = intOrNull(pid);
      const ballInt = intOrNull(rawS.ballId);
      slots.push({
        slot: slotId,
        name: sname || (pidInt ? (POKEMON_NAMES[pidInt] ?? null) : tx(m.selvagem, { n: slotId })),
        pokeId: pidInt,
        looktype: lookFor(pidInt, rawS.looktype ?? null),
        level: rawS.level ?? null,
        shiny: !!rawS.shiny,
        inferred: !!rawS.inferred,
        hp: rawS.hp ?? null,
        maxHp: rawS.maxHp ?? null,
        state: get(rawS, "state", "fighting"),
        lastMove: rawS.lastMove ?? null,
        lastDamage: rawS.lastDamage ?? null,
        ballId: ballInt,
        ballName: ballInt !== null ? (BALL_NAMES[ballInt] ?? null) : null,
        chance: rawS.chance ?? null,
        xp: rawS.xp ?? null,
        gold: rawS.gold ?? null,
        drops: rawS.drops || [],
        ageMs: Math.max(0, Math.trunc((nowMono - get(rawS, "_t", nowMono)) * 1000)),
      });
    }
    const huntSpecies: Dict[] = [];
    if (huntObj) {
      for (const e of (huntObj.especies || []) as unknown[]) {
        if (!isDict(e) || !e.pokeId) continue;
        const epid = intOrNull(e.pokeId);
        if (epid === null) continue;
        huntSpecies.push({
          pokeId: epid,
          name: e.nome || POKEMON_NAMES[epid] || `#${epid}`,
          points: get(e, "pontos", 0),
          looktype: lookFor(epid),
        });
      }
    }
    const pk = conn.hunt.activePokemon();
    return {
      account: `acc${conn.acc.index}`,
      numericId: conn.acc.index,
      nick: conn.acc.nick,
      state: conn.state,
      paused: !!(conn.manualPaused || conn.state === State.PAUSED_MANUAL),
      farmPaused: !!conn.farmPaused,
      farmPausePending: !!conn._farmPausePendingCenter,
      location: conn.currentLocation(),
      escapeRopes: pyInt((conn.estado.items || {})["70010"] || 0),
      lastReason: conn.lastReason,
      combatLockMs: conn.combatLockMs(),
      hunt: slug ? {
        slug,
        name: (s && s.nome ? s.nome : (huntObj || {}).nome) || slug,
        level: (huntObj || {}).nivel || 0,
        kills: s ? s.kills : 0,
        minutes: s ? pyRound(s.elapsedH * 60, 1) : 0,
        species: huntSpecies,
      } : null,
      pokemon: pk ? {
        name: get(pk, "nome", "?"),
        hp: get(pk, "hp", 0),
        maxHp: get(pk, "maxHp", 0),
        level: pk.level ?? null,
        looktype: lookOf(pk),
        shiny: !!pk.shiny,
      } : null,
      slots,
      events: [...conn.hunt.liveEvents],
    };
  });

  router.post("/api/accounts/:acc_id/farm-pause", async (req) => {
    /** Pausa/retoma o farm mantendo a conta ONLINE (desliga autoVoltarHunt, envia ao Centro e fica parada lá). */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, FarmPauseIn, { optional: true });
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    const force = body ? body.force : null;
    let target: boolean;
    if (force !== null) target = true;
    else target = body === null || body.paused === null ? !conn.farmPaused : !!body.paused;
    try {
      return await conn.setFarmPause(target, { force });
    } catch (e) {
      if (!isRuntimeError(e)) throw e;
      return json(409, { error: e.message });
    }
  });

  router.post("/api/bulk/farm-pause", async (req) => {
    /** Pausa/retoma o farm (Centro Pokémon) em todas as contas gerenciadas. */
    const body = validateBody(req, BulkPauseIn);
    const conns = manager.connections();
    for (const c of conns) await c.setFarmPause(body.paused);
    return { ok: true, farmPaused: body.paused, count: conns.length };
  });

  router.post("/api/accounts/:acc_id/center", async (req) => {
    /** Envia a conta ao Centro Pokémon (`centro.ir`, Escape Rope ou `centro.desistir`). */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, CenterIn, { optional: true });
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return json(409, { error: tx(m.offlineAgora) });
    const force = body ? body.force : null;
    if (force === "rope") {
      const ropes = pyInt((conn.estado.items || {})["70010"] || 0);
      if (ropes <= 0) return json(409, { error: tx(m.semRope) });
      await conn.hunt.useEscapeRope();
      conn.hunt._pushLiveEvent("center", { name: conn.acc.nick, manual: true, method: "rope" });
      return { ok: true, method: "rope" };
    }
    if (force === "forfeit") {
      await conn.hunt.forfeitCombat();
      conn.hunt._pushLiveEvent("center", { name: conn.acc.nick, manual: true, method: "forfeit" });
      return { ok: true, method: "forfeit" };
    }
    if (conn.isInCenterPlaza()) {
      // Já no Centro: `centro.ir` não faz nada e chegar não cura; pede a cura à Enfermeira Joy de novo.
      await conn.hunt.healAtCenter();
      return { ok: true, method: "heal" };
    }
    const lock = conn.combatLockMs();
    if (lock > 0) return json(409, { error: tx(m.emCombate, { s: floorDiv(lock + 999, 1000) }) });
    await conn.hunt.goToCenter(); // a cura sai sozinha ao chegar (AccountConnection._healOnCenterArrival)
    conn.hunt._pushLiveEvent("center", { name: conn.acc.nick, manual: true });
    return { ok: true };
  });

  router.post("/api/accounts/:acc_id/team/active", async (req) => {
    /** Troca qual Pokémon da equipe da conta fica ativo (`team.active`). */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, ActivePokemonIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    const pks = (conn.estado.pokemons || []) as unknown[];
    const target = pks.find((p): p is Dict => isDict(p) && p.id === body.pokemonId);
    if (!target) return json(404, { error: tx(m.pkNaoEncontrado) });
    if ((target.slot === null || target.slot === undefined) && conn.estado.activeId !== body.pokemonId) {
      return json(400, { error: tx(m.foraEquipeAtiva) });
    }
    await conn.setActivePokemon(body.pokemonId);
    for (let i = 0; i < 10; i++) {
      await sleep(0.2);
      if (conn.estado.activeId === body.pokemonId) return { ok: true, confirmed: true, pokemonId: body.pokemonId };
    }
    return { ok: true, confirmed: false, pokemonId: body.pokemonId };
  });

  const findPk = (conn: AccountConnection, id: number): Dict | null =>
    ((conn.estado.pokemons || []) as unknown[]).find((p): p is Dict => isDict(p) && p.id === id) ?? null;
  const inTeam = (p: Dict | null) => !!p && p.slot !== null && p.slot !== undefined;
  /** Espera o estado do jogo refletir a mudança (até ~2s); devolve se confirmou. */
  const waitFor = async (ok: () => boolean): Promise<boolean> => {
    for (let i = 0; i < 10; i++) {
      await sleep(0.2);
      if (ok()) return true;
    }
    return false;
  };

  router.post("/api/accounts/:acc_id/team/move", async (req) => {
    /** Põe um Pokémon do Depot/Coleção num slot da equipe, ou tira da equipe (`slot: null`) (`team.move`). */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, TeamMoveIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    const pk = findPk(conn, body.pokemonId);
    if (!pk) return json(404, { error: tx(m.pkNaoEncontrado) });
    const pks = (conn.estado.pokemons || []) as unknown[];
    let slot: number | null = body.slot ?? null;
    if (slot === null) {
      if (!inTeam(pk)) return json(400, { error: tx(m.foraEquipe) });
      const others = pks.filter((p): p is Dict => isDict(p) && inTeam(p) && p.id !== pk.id);
      if (!others.length) return json(400, { error: tx(m.equipeMinima) });
      if (conn.estado.activeId === pk.id) {
        // O jogo recusa tirar o ativo sem substituto: ativa o próximo da equipe antes.
        await conn.setActivePokemon(pyInt(others[0].id));
        await waitFor(() => conn.estado.activeId !== pk.id);
      }
    } else {
      if (slot < 0 || slot >= TEAM_SIZE) return json(400, { error: tx(m.slotInvalido, { max: TEAM_SIZE - 1 }) });
      const occupant = pks.find((p): p is Dict => isDict(p) && p.slot === slot && p.id !== pk.id);
      if (occupant) return json(409, { error: tx(m.slotOcupado) });
    }
    await conn.moveTeam(body.pokemonId, slot);
    const confirmed = await waitFor(() => (findPk(conn, body.pokemonId)?.slot ?? null) === slot);
    return { ok: true, confirmed, pokemonId: body.pokemonId, slot };
  });

  router.post("/api/accounts/:acc_id/team/swap", async (req) => {
    /** Troca um Pokémon da equipe (`outId`) por outro fora dela (`inId`), no mesmo slot. */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, TeamSwapIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    const out = findPk(conn, body.outId);
    const inn = findPk(conn, body.inId);
    if (!out || !inn) return json(404, { error: tx(m.pkNaoEncontrado) });
    if (!inTeam(out)) return json(400, { error: tx(m.saiForaEquipe) });
    if (inTeam(inn)) return json(400, { error: tx(m.entraNaEquipe) });
    const slot = pyInt(out.slot);
    const wasActive = conn.estado.activeId === out.id;
    await conn.moveTeam(body.outId, null);
    if (!(await waitFor(() => !inTeam(findPk(conn, body.outId))))) {
      return json(409, { error: tx(m.naoTirou) });
    }
    await conn.moveTeam(body.inId, slot);
    const confirmed = await waitFor(() => findPk(conn, body.inId)?.slot === slot);
    if (confirmed && wasActive) await conn.setActivePokemon(body.inId);
    return { ok: true, confirmed, slot };
  });

  router.post("/api/accounts/:acc_id/pokemon/sell", async (req) => {
    /** Vende UM Pokémon do Depot ao NPC (`shop.sellPokemon`). Irreversível: o dashboard confirma antes. */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, SellPokemonIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    const pk = findPk(conn, body.pokemonId);
    if (!pk) return json(404, { error: tx(m.pkNaoEncontrado) });
    if (inTeam(pk) || conn.estado.activeId === pk.id) return json(400, { error: tx(m.tireDaEquipe) });
    if (pk.starter) return json(400, { error: tx(m.inicial) });
    if (_collectionIds(conn.estado).has(body.pokemonId)) {
      return json(400, { error: tx(m.colecao) });
    }
    if (pk.heldItemId === XP_SHARE_HELD_ID) return json(400, { error: tx(m.expShare) });
    await conn.sellPokemon(body.pokemonId);
    const confirmed = await waitFor(() => !findPk(conn, body.pokemonId));
    return { ok: true, confirmed, pokemonId: body.pokemonId };
  });

  router.post("/api/accounts/:acc_id/auto-colecao", async (req) => {
    /** Salva critérios de Auto-Coleção diretamente no jogo (shop.autoColecao). */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, AutoColecaoIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    const regra = _normalizeAutoColecao({ autoColecao: body.regra });
    await conn.setAutoColecao(regra);
    return { ok: true, regra };
  });

  router.post("/api/accounts/:acc_id/collection/move", async (req) => {
    /** Move um Pokémon entre Coleção e Depot (colecao.mover). */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, CollectionMoveIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    if (!conn.canSend) return OFFLINE();
    await conn.moveCollection(pyInt(body.pokemonId), body.to);
    return { ok: true, pokemonId: pyInt(body.pokemonId), to: body.to };
  });

  router.post("/api/accounts/:acc_id/automation", async (req) => {
    /** Ativa ou desativa itens de automação em tempo real (sem reiniciar a conexão da conta). */
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, AutomationPatchIn);
    const conn = connOf(accId);
    if (!conn) return NOT_FOUND();
    const sent = fieldsSet(body);
    const has = (k: string) => sent.has(k) && body[k] !== null;
    const opts: Dict = {};
    const accChanges: Dict = {};
    const both = (k: string, v: unknown) => {
      opts[k] = v;
      accChanges[k] = v;
    };
    if (has("autoCatch")) {
      both("auto_catch", !!body.autoCatch);
      conn.balls.enabled = !!body.autoCatch;
    }
    if (has("autoPotion")) both("auto_potion", !!body.autoPotion);
    if (has("potionThreshold")) both("potion_restock_threshold", clamp(body.potionThreshold, 0, 100000));
    if (has("potionQty")) both("potion_restock_qty", clamp(body.potionQty, 1, 100000));
    if (has("autoBallRestock")) both("auto_ball_restock", !!body.autoBallRestock);
    if (has("ballThreshold")) both("ball_restock_threshold", clamp(body.ballThreshold, 0, 100000));
    if (has("ballQty")) both("ball_restock_qty", clamp(body.ballQty, 1, 100000));
    if (has("autoReviveRestock")) both("auto_revive_restock", !!body.autoReviveRestock);
    if (has("reviveId")) {
      const rid = pyInt(body.reviveId);
      if (!KNOWN_REVIVE_IDS.has(rid)) {
        return json(400, { error: tx(m.reviveInvalido) });
      }
      both("revive_id", rid);
    }
    if (has("reviveThreshold")) both("revive_restock_threshold", clamp(body.reviveThreshold, 0, 100000));
    if (has("reviveQty")) both("revive_restock_qty", clamp(body.reviveQty, 1, 100000));
    if (has("autoPotionFallback")) both("auto_potion_fallback", !!body.autoPotionFallback);
    if (has("autoCenter")) both("auto_center", !!body.autoCenter);
    if (has("autoCenterHpPct")) both("auto_center_hp_pct", clamp(body.autoCenterHpPct, 5, 80));
    if (has("goldReserve")) both("gold_reserve", Math.max(0, body.goldReserve));
    if (has("huntSlug")) {
      const slugV = String(body.huntSlug).trim();
      opts.hunt_slug = slugV;
      accChanges.hunt_slug = slugV || null;
      if (slugV) {
        // Ao escolher uma hunt fixa específica, desliga auto_best_hunt para não conflitar
        both("auto_best_hunt", false);
        if (conn.canSend && !conn.farmPaused) conn.queueHunt(slugV);
      }
    }
    if (has("autoBestHunt")) {
      const on = !!body.autoBestHunt;
      both("auto_best_hunt", on);
      if (on) {
        // Ao ligar auto_best_hunt, limpa hunt fixa para não conflitar
        opts.hunt_slug = "";
        accChanges.hunt_slug = null;
        conn._lastAutoHuntAt = 0.0;
      }
    }
    if (has("autoBestHuntRegion")) {
      const reg = String(body.autoBestHuntRegion || "all").trim().toLowerCase() || "all";
      both("auto_best_hunt_region", reg);
      if (!sent.has("autoBestHuntSlug")) {
        opts.auto_best_hunt_slug = "";
        accChanges.auto_best_hunt_slug = null;
      }
      conn._lastAutoHuntAt = 0.0;
    }
    if (has("autoBestHuntPriority")) {
      const rawP = String(body.autoBestHuntPriority || "xp").trim();
      const prio = ["xp", "xpTreinador", "ouro", "shiny", "fragmento"].includes(rawP) ? rawP : "xp";
      both("auto_best_hunt_priority", prio);
      if (!sent.has("autoBestHuntSlug")) {
        opts.auto_best_hunt_slug = "";
        accChanges.auto_best_hunt_slug = null;
      }
      conn._lastAutoHuntAt = 0.0;
    }
    if (has("autoBestHuntSlug")) {
      const simSlug = String(body.autoBestHuntSlug || "").trim();
      opts.auto_best_hunt_slug = simSlug;
      accChanges.auto_best_hunt_slug = simSlug || null;
      conn.noteSimSlug(simSlug);
      conn._lastAutoHuntAt = 0.0;
    }
    if (has("autoPassClaim")) {
      both("auto_pass_claim", !!body.autoPassClaim);
      if (body.autoPassClaim) conn._lastPassClaimAt = 0.0;
    }
    if (has("pvpAuto")) {
      both("pvp_auto", !!body.pvpAuto);
      conn.pvp.auto = !!body.pvpAuto;
    }
    const changed = Object.keys(accChanges);
    if (changed.length) {
      const patch: Dict = {};
      for (const k of changed) patch[camel(k)] = accChanges[k];
      conn.acc = { ...conn.acc, ...patch };
      const restockKeys = new Set([
        "auto_potion", "potion_restock_threshold", "potion_restock_qty",
        "auto_ball_restock", "ball_restock_threshold", "ball_restock_qty",
        "auto_revive_restock", "revive_id", "revive_restock_threshold", "revive_restock_qty",
      ]);
      if (changed.some((k) => restockKeys.has(k))) conn.rebuildRestockers();
      store.updateAccount(accId, { options: opts });
    }
    const gamePatch: Dict = {};
    if (has("gameAutoPotion")) gamePatch.autoPotion = !!body.gameAutoPotion;
    if (has("gameAutoRevive")) gamePatch.autoRevive = !!body.gameAutoRevive;
    if (has("reviveId") && conn.canSend) gamePatch.reviveIds = [pyInt(body.reviveId)];
    if (has("autoVoltarHunt")) gamePatch.autoVoltarHunt = !!body.autoVoltarHunt;
    if (has("hpLimiarPct")) {
      const pct = clamp(body.hpLimiarPct, 10, 95);
      gamePatch.hpLimiar = pyRound(pct / 100.0, 2);
    }
    if (Object.keys(gamePatch).length) {
      if (!conn.canSend) return json(409, { error: tx(m.offlineCura) });
      await conn.setAutomation(gamePatch);
      if (!isDict(conn.estado.automation)) conn.estado.automation = {};
      Object.assign(conn.estado.automation, gamePatch);
    }
    return { ok: true, automation: _automationSnapshot(conn) };
  });

  router.get("/api/captures", (req) => {
    /** Histórico de capturas (tentativas de bola) salvo em banco + estatísticas agregadas. */
    const q = validateQuery(req, {
      account: opt(F.str()),
      only_caught: F.bool({ default: false }),
      only_shiny: F.bool({ default: false }),
      limit: F.int({ default: 200 }),
    });
    let accId: number | null = null;
    if (q.account && q.account !== "all") {
      const digits = [...String(q.account)].filter((ch) => ch >= "0" && ch <= "9").join("");
      if (digits) accId = parseInt(digits, 10);
    }
    const items = store.listCaptures({ accountId: accId, onlyCaught: q.only_caught, onlyShiny: q.only_shiny, limit: q.limit }) as Dict[];
    for (const it of items) it.ballName = it.ballId ? (BALL_NAMES[it.ballId] ?? null) : null;
    const stats = store.captureStats(accId) as Dict;
    for (const b of stats.byBall as Dict[]) b.ballName = BALL_NAMES[b.ballId] || tx(m.bola, { n: b.ballId });
    return { stats, items };
  });

  // ---------------------------------------------------------- Ações em Massa (Modo Eco)
  router.post("/api/bulk/pause", async (req) => {
    /** Pausa ou retoma todas as contas gerenciadas de uma vez. */
    const body = validateBody(req, BulkPauseIn);
    const conns = manager.connections();
    for (const c of conns) await c.setManualPause(body.paused);
    return { ok: true, paused: body.paused, count: conns.length };
  });

  router.post("/api/bulk/center", async () => {
    /** Envia todas as contas online (fora de trava de combate) ao Centro Pokémon. */
    const sent: string[] = [];
    const skipped: string[] = [];
    for (const c of manager.connections()) {
      if (!c.canSend || (c.combatLockMs() > 0 && !c.isInCenterPlaza())) {
        skipped.push(c.acc.nick);
        continue;
      }
      try {
        if (c.isInCenterPlaza()) {
          await c.hunt.healAtCenter();
          sent.push(c.acc.nick);
          continue;
        }
        await c.hunt.goToCenter();
        c.hunt._pushLiveEvent("center", { name: c.acc.nick, manual: true });
        sent.push(c.acc.nick);
      } catch (e) {
        log.debug(`bulk center ${c.acc.nick}: ${String(e)}`);
        skipped.push(c.acc.nick);
      }
    }
    return { ok: true, sent, skipped };
  });

  router.post("/api/bulk/equip", async (req) => {
    /** Equipa a mesma Poção, Bola ou Revive em todas as contas online. */
    const body = validateBody(req, BulkEquipIn);
    const isBall = body.kind === "ball";
    const isRevive = body.kind === "revive";
    const valid = isBall ? Object.hasOwn(BALL_NAMES, body.id) : (isRevive ? KNOWN_REVIVE_IDS : KNOWN_POTION_IDS).has(body.id);
    if (!valid) return json(400, { error: tx(m.itemDesconhecido) });
    const field = isBall ? "ballIds" : (isRevive ? "reviveIds" : "potionIds");
    const optKey = isBall ? "ball_id" : (isRevive ? "revive_id" : "potion_id");
    const updated: string[] = [];
    const skipped: string[] = [];
    for (const c of manager.connections()) {
      if (!c.canSend) {
        skipped.push(c.acc.nick);
        continue;
      }
      try {
        await c.setAutomation({ [field]: [body.id] });
        c.acc = { ...c.acc, [camel(optKey)]: body.id };
        store.updateAccount(c.acc.index, { options: { [optKey]: body.id } });
        updated.push(c.acc.nick);
      } catch (e) {
        log.debug(`bulk equip ${c.acc.nick}: ${String(e)}`);
        skipped.push(c.acc.nick);
      }
    }
    return { ok: true, updated, skipped };
  });

  router.post("/api/bulk/hunt", async (req) => {
    /** Seleciona (ou coloca na fila de combate) a mesma hunt em todas as contas online. */
    const body = validateBody(req, BulkHuntIn);
    const sent: string[] = [];
    const queued: string[] = [];
    const skipped: string[] = [];
    const autoOff: string[] = [];
    for (const c of manager.connections()) {
      if (!c.canSend || !huntSlugs(c).has(body.slug)) {
        skipped.push(c.acc.nick);
        continue;
      }
      if (pinManualHunt(c, body.slug)) autoOff.push(c.acc.nick);
      if (c.combatLockMs() > 0) {
        c.queueHunt(body.slug);
        queued.push(c.acc.nick);
      } else {
        try {
          c.queueHunt(null);
          await c.hunt.selectHunt(body.slug);
          sent.push(c.acc.nick);
        } catch (e) {
          log.debug(`bulk hunt ${c.acc.nick}: ${String(e)}`);
          skipped.push(c.acc.nick);
        }
      }
    }
    return { ok: true, sent, queued, skipped, autoHuntOff: autoOff };
  });
}
