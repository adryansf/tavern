/**
 * Equipe do PVP e fichas: lista de Pokémon para montar a equipe, salvar o tabuleiro, ficha do Pokémon e da espécie.
 *
 *     GET  /api/pvp/:conta/roster        Pokémon da conta (filtros, ordem e páginas)
 *     GET  /api/pvp/:conta/team-view     equipe atual com as casas finais do tabuleiro
 *     POST /api/pvp/:conta/team          {ids, casas} salva a equipe no jogo (pvp.time.salvar)
 *     GET  /api/pvp/:conta/pokemon/:id   ficha do Pokémon (+ espécie)
 *     GET  /api/pvp/species/:id          ficha da espécie
 */
import { isDict, isNum, json, msgs, sorted, tx, type Dict, type Router } from "@tavern/core";
import type { AccountConnection } from "../connection.ts";
import type { AccountManager } from "../manager.ts";
import { fichaDoJogo } from "../ficha-jogo.ts";
import { calculadora } from "../pokemon-calc.ts";
import * as pw from "../pvp-power.ts";
import { lookOf } from "../sprite-outfit.ts";
import { loadCatalog } from "./actions-api.ts";
import { F, opt, pathInt, validateBody, validateQuery } from "./validate.ts";

/** Catálogo de espécies por pokeId (o `full` do load_catalog). */
export type SpeciesMap = Map<number, Dict>;

export const ROSTER_MAX = 80;
export const SORTS: Record<string, (r: Dict) => number> = {
  poder: (r) => r.pvpPower, nivel: (r) => r.level, nota: (r) => r.grade || 0,
  iv: (r) => r.ivTotal, qualidade: (r) => r.quality || 0, pve: (r) => r.power || 0,
};
const m = msgs({
  semConta: { pt: "Conta não encontrada ou desligada.", en: "Account not found or turned off.", es: "Cuenta no encontrada o apagada." },
  offline: { pt: "Conta offline.", en: "Account offline.", es: "Cuenta desconectada." },
  equipeInvalida: {
    pt: "Equipe inválida: Pokémon repetido ou que não é da conta.",
    en: "Invalid team: duplicate Pokémon or one that isn't on this account.",
    es: "Equipo no válido: Pokémon repetido o que no es de la cuenta.",
  },
  semEspecie: { pt: "Espécie não encontrada.", en: "Species not found.", es: "Especie no encontrada." },
  semPokemon: { pt: "Pokémon não encontrado nessa conta.", en: "Pokémon not found on this account.", es: "Pokémon no encontrado en esta cuenta." },
});
// getter: o texto sai no idioma atual na hora de responder
export const NO_ACCOUNT = { get error() { return tx(m.semConta); } };

export const TeamIn = {
  ids: F.list(F.int(), { maxLength: pw.TEAM_MAX }),
  casas: F.dict(F.int(), { default: {} }),
};

/** Leitura `species.get(k)` (chaves int; None/inválido → null). */
const spGet = (species: SpeciesMap, k: unknown): Dict | null =>
  (typeof k === "number" ? species.get(k) : undefined) ?? null;

export function _ivTotal(pk: Dict): number {
  return Object.values((pk.ivs as Dict) || {}).reduce<number>((a, v) => (isNum(v) ? a + v : a), 0);
}

export function rosterRow(pk: Dict, esp: Dict | null, inTeam: boolean): Dict {
  const types = (pk.tipos as unknown[] | undefined)?.length
    ? pk.tipos : [(esp ?? {}).type1, (esp ?? {}).type2].filter((t) => t);
  return {
    id: pk.id ?? null, speciesId: pk.speciesId ?? null, name: pk.nome ?? null, level: pk.level || 1,
    looktype: lookOf(pk), shiny: Boolean(pk.shiny), types,
    pvpPower: pw.pvpPower(pk, esp), pvpLevel: pw.arenaLevel(pk.level ?? null), power: pk.poder ?? null,
    quality: pk.quality ?? null, potency: pk.potencia ?? null, grade: pk.nota ?? null, ivTotal: _ivTotal(pk),
    range: pw.speciesRange(esp), hunting: pk.slot != null, inTeam,
    refined: Boolean(pk.refino),
  };
}

export function _owned(c: AccountConnection): Map<unknown, Dict> {
  const out = new Map<unknown, Dict>();
  for (const p of (c.estado.pokemons as unknown[]) || []) if (isDict(p)) out.set(p.id ?? null, p);
  return out;
}

export function _brief(e: Dict | null | undefined): Dict | null {
  return !e ? null : { pokeId: e.pokeId, name: e.name ?? null, looktype: e.looktype ?? null };
}

export function evolution(species: SpeciesMap, esp: Dict): Dict {
  const pid = Number(esp.pokeId);
  const prev = [...species.values()].find((e) => e.evolvesToId === pid) ?? null;
  const nxt = spGet(species, Math.trunc(Number(esp.evolvesToId || 0)));
  return { prev: _brief(prev), next: _brief(nxt), level: esp.evolveLevel || 0,
    prevLevel: (prev ?? {}).evolveLevel || 0 };
}

export function speciesPayload(esp: Dict, species: SpeciesMap, c: AccountConnection | null): Dict {
  const pid = Number(esp.pokeId);
  const dex: Dict = (c ? ((c.estado.pokedex as Dict) || {})[String(pid)] : null) || {};
  const found: Dict[] = [];
  for (const h of c ? c.hunts : []) {
    if (!isDict(h)) continue;
    const hit = ((h.especies as unknown[]) || []).find((e) => isDict(e) && e.pokeId === pid) as Dict | undefined;
    if (hit) found.push({ slug: h.slug ?? null, name: h.nome ?? null, level: h.nivel ?? null, points: hit.pontos ?? null });
  }
  return { species: { ...esp }, range: pw.speciesRange(esp), evolution: evolution(species, esp),
    pokedex: { defeated: dex.k ?? null, captured: dex.c ?? null }, foundIn: found };
}

/** Espécie do Pokémon. Fichas públicas (chat, mercado) podem vir sem `speciesId`: cai para o nome. */
export function findSpecies(pk: Dict, species: SpeciesMap): Dict | null {
  let esp = spGet(species, pk.speciesId);
  if (esp === null && pk.nome) {
    const nome = String(pk.nome).trim().toLowerCase();
    esp = [...species.values()].find((e) => String(e.name || "").toLowerCase() === nome) ?? null;
  }
  return esp;
}

/**
 * Ficha completa de um Pokémon (da conta, ou de outro jogador quando `c` é null).
 *
 * Em Pokémon de outro jogador não há Pokédex a mostrar; `huntsFrom` só empresta a lista de hunts.
 */
export function sheetPayload(pk: Dict, species: SpeciesMap, c: AccountConnection | null,
  { huntsFrom = null }: { huntsFrom?: AccountConnection | null } = {}): Dict {
  const esp = findSpecies(pk, species);
  const stats: Dict = pk.stats || {};
  const out: Dict = {
    pokemon: { ...pk },
    combatHp: Math.max(24, pw._round((stats.hp || 0) * pw.COMBAT_HP_MULT)),
    pvpPower: 0, pvpLevel: pw.arenaLevel(pk.level || 1), pvePower: 0,
    bases: null, range: pw.speciesRange(esp),
    species: null, evolution: { prev: null, next: null, level: 0, prevLevel: 0 },
    pokedex: { defeated: null, captured: null }, foundIn: [], calc: null, ficha: null,
  };
  if (esp === null) return out; // ex.: formas Mega, que o catálogo de espécies não tem
  try {
    const pvpPower = pw.pvpPower(pk, esp);
    const pvePower = pw.pvePower(pk, esp);
    const bases = pw.bases(esp, pk.refino ?? null);
    Object.assign(out, { pvpPower, pvePower, bases });
  } catch {
    // ficha pública incompleta: mostra o resto sem os poderes
  }
  if (!("speciesId" in out.pokemon)) out.pokemon.speciesId = esp.pokeId ?? null;
  try {
    out.calc = calculadora(pk, esp, species);
  } catch {
    out.calc = null; // uma ficha estranha não derruba a ficha inteira, só some a aba
  }
  try {
    // Os campos da cópia "Copiar p/ ChatGPT", com as regras do jogo (ver ficha-jogo.ts).
    out.ficha = fichaDoJogo(pk, esp, species, (c ?? huntsFrom)?.fichaCfg ?? {});
  } catch {
    out.ficha = null;
  }
  if (c !== null) Object.assign(out, speciesPayload(esp, species, c));
  else {
    Object.assign(out, speciesPayload(esp, species, huntsFrom));
    out.pokedex = { defeated: null, captured: null };
  }
  return out;
}

export async function speciesMap(): Promise<SpeciesMap> {
  const cat = await loadCatalog();
  return cat?.full ?? new Map();
}

const zip = <A, B>(a: A[], b: B[]): [A, B][] => a.slice(0, Math.min(a.length, b.length)).map((x, i) => [x, b[i]!]);

export function registerPvpTeamRoutes(router: Router, manager: AccountManager): void {
  router.get("/api/pvp/:acc_id/roster", async (req) => {
    const accId = pathInt(req, "acc_id");
    const qp = validateQuery(req, {
      q: F.str({ default: "" }), tipo: F.str({ default: "" }), iv: F.int({ default: 0 }),
      shiny: F.bool({ default: false }), local: F.str({ default: "todos" }), ord: F.str({ default: "poder" }),
      offset: F.int({ default: 0 }), limit: F.int({ default: 60 }),
    });
    const c = manager.get(accId);
    if (c == null) return json(404, NO_ACCOUNT);
    const species = await speciesMap();
    const team = new Set<unknown>(c.pvp.team);
    const q = qp.q.trim().toLowerCase();
    const tipo = qp.tipo.trim().toUpperCase();
    const local: string = qp.local;
    let rows: Dict[] = [];
    for (const pk of _owned(c).values()) {
      if (qp.shiny && !pk.shiny) continue;
      if ((local === "equipe") !== (pk.slot != null) && (local === "equipe" || local === "colecao")) continue;
      if (_ivTotal(pk) < qp.iv) continue;
      const types = ((pk.tipos as unknown[]) || []).map((t) => String(t).toUpperCase());
      if (tipo && !types.includes(tipo)) continue;
      if (q && !String(pk.nome || "").toLowerCase().includes(q) && !types.some((t) => t.toLowerCase().includes(q))) continue;
      rows.push(rosterRow(pk, spGet(species, pk.speciesId), team.has(pk.id ?? null)));
    }
    rows = sorted(rows, SORTS[qp.ord] ?? SORTS.poder!, true);
    const limit = Math.max(1, Math.min(ROSTER_MAX, qp.limit));
    const offset = Math.max(0, qp.offset);
    return { total: rows.length, owned: _owned(c).size, offset, items: rows.slice(offset, offset + limit) };
  });

  /** Equipe atual com as casas finais (as salvas + o preenchimento automático), pronta para o editor. */
  router.get("/api/pvp/:acc_id/team-view", async (req) => {
    const accId = pathInt(req, "acc_id");
    const c = manager.get(accId);
    if (c == null) return json(404, NO_ACCOUNT);
    const species = await speciesMap();
    const mine = _owned(c);
    const ids = (c.pvp.team as unknown[]).filter((i) => mine.has(i)) as number[];
    const ranges = ids.map((i) => pw.speciesRange(spGet(species, mine.get(i)!.speciesId)));
    const houses = pw.fillHouses(ids.map((i) => ((c.pvp.houses as Dict) || {})[String(i)] ?? null), ranges);
    return { ids, casas: Object.fromEntries(zip(ids, houses).map(([i, h]) => [String(i), h])),
      members: ids.map((i) => rosterRow(mine.get(i)!, spGet(species, mine.get(i)!.speciesId), true)) };
  });

  router.post("/api/pvp/:acc_id/team", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, TeamIn);
    const c = manager.get(accId);
    if (c == null || !c.canSend) return json(409, { error: tx(m.offline), code: "offline" });
    const mine = _owned(c);
    const ids: number[] = body.ids;
    if (new Set(ids).size !== ids.length || ids.some((i) => !mine.has(i))) {
      return json(400, { error: tx(m.equipeInvalida) });
    }
    const species = await speciesMap();
    const ranges = ids.map((i) => pw.speciesRange(spGet(species, mine.get(i)!.speciesId)));
    const houses = pw.fillHouses(ids.map((i) => body.casas[String(i)] ?? null), ranges);
    const mapa: Record<string, number> = Object.fromEntries(zip(ids, houses).map(([i, h]) => [String(i), h]));
    const err = await c.pvp.saveTeam(ids, mapa);
    if (err) return json(409, { error: err, code: "refused" });
    return { ok: true, ids, casas: mapa };
  });

  router.get("/api/pvp/species/:pid", async (req) => {
    const pid = pathInt(req, "pid");
    const qp = validateQuery(req, { account: opt(F.int()) });
    const species = await speciesMap();
    const esp = spGet(species, pid);
    if (esp === null) return json(404, { error: tx(m.semEspecie) });
    return speciesPayload(esp, species, qp.account !== null ? (manager.get(qp.account) ?? null) : null);
  });

  router.get("/api/pvp/:acc_id/pokemon/:pid", async (req) => {
    const accId = pathInt(req, "acc_id");
    const pid = pathInt(req, "pid");
    const c = manager.get(accId) ?? null;
    const pk = c ? _owned(c).get(pid) : undefined;
    if (pk == null) return json(404, { error: tx(m.semPokemon) });
    return sheetPayload(pk, await speciesMap(), c);
  });
}
