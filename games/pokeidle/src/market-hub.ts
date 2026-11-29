/**
 * Histórico do mercado vindo do pokeidleguide.io (site da comunidade que guarda as vendas desde 08/10).
 *
 * Usado só para os períodos de 7 e 30 dias e para o gráfico de preço dos itens: o site entrega o que o nosso coletor
 * ainda não tem (semanas de histórico, mediana e quartis). Sem documentação oficial da API, então tudo aqui é defensivo:
 * cache em memória (resumo 5 min, série 1 h), uma consulta por vez para cada endereço, tempo limite curto e, se o site
 * cair, o painel volta para os dados locais. Só leitura e só GET; nada do painel é enviado para lá.
 */
import { diskCache } from "./disk-cache.ts";
import { ARQUIVOS, arquivoDaEspecie } from "./market-pricing.ts";
import { OUTLAND_MIN } from "./pokemon-calc.ts";
import { createLogger, httpRequest, isDict, isInt, isNum, monotonic, msgs, Mutex, pyInt, pyRound, truthy, tx, type Dict } from "@tavern/core";

const tm = msgs({
  siteRespondeu: { pt: "o site respondeu {status}", en: "the site responded {status}", es: "el sitio respondió {status}" },
  siteNaoRespondeu: { pt: "o site não respondeu ({nome})", en: "the site didn't respond ({nome})", es: "el sitio no respondió ({nome})" },
  semSprite: { pt: "sem sprite ({nome})", en: "no sprite ({nome})", es: "sin sprite ({nome})" },
});

const log = createLogger("market");
export const SITE = "https://pokeidleguide.io";
export const BASE = `${SITE}/api/mercado`;
export const TTL_NAMES_S = 24 * 3600;
export const SPRITES_MAX = 1500;
export const TIMEOUT_S = 8;
export const TTL_RESUMO_S = 300;
export const TTL_SERIE_S = 3600;
export const STALE_MAX_S = 24 * 3600; // se o site cair, ainda vale mostrar o que veio nas últimas 24 h
export const MAX_DAYS = 30;
export const MOEDA: Record<string, string> = { gold: "ouro", orb: "gema" };
export const TOP_GROUPS = 60;
export const TOP_MOVERS = 6;
export const MOVER_MIN_SALES = 5;

export class HubError extends Error {
  override name = "HubError";
  status: number | null = null;
}
export const TTL_PRECOS_S = 6 * 3600; // o arquivo de vendas por espécie sai uma vez por dia
export const TOP_TRENDS = 120;
export const SHINY_SALES = 15;

export class HubClient {
  _cache = new Map<string, [number, unknown]>();
  _locks = new Map<string, Mutex>();
  _sprites = new Map<number, Buffer | null>(); // espécie -> PNG (null = o site não tem)
  _spriteAt = new Map<number, number>();

  async _fetch(url: string): Promise<unknown> {
    try {
      const response = await httpRequest(url, { timeout: TIMEOUT_S, signal: AbortSignal.timeout(TIMEOUT_S * 1000),
        headers: { "User-Agent": "Tavern", Accept: "application/json" } });
      if (response.status !== 200) {
        const e = new HubError(tx(tm.siteRespondeu, { status: response.status }));
        e.status = response.status;
        throw e;
      }
      return response.json();
    } catch (error) {
      if (error instanceof HubError) throw error;
      throw new HubError(tx(tm.siteNaoRespondeu, { nome: String(error.name) }), { cause: error });
    }
  }

  async get(path: string, ttl: number): Promise<unknown> {
    const url = path.startsWith("https://") ? path : `${BASE}/${path}`;
    const hit = this._cache.get(url);
    if (hit && monotonic() - hit[0] < ttl) return hit[1];
    const lock = this._locks.get(url) ?? new Mutex();
    this._locks.set(url, lock);
    return lock.run(async () => {
      const hit = this._cache.get(url);
      if (hit && monotonic() - hit[0] < ttl) return hit[1];
      try {
        const data = await this._fetch(url);
        this._cache.set(url, [monotonic(), data]);
        return data;
      } catch (error) {
        if (error instanceof HubError && hit && monotonic() - hit[0] < STALE_MAX_S) {
          log.warn(`pokeidleguide.io fora do ar: usando a resposta guardada de ${path}`);
          return hit[1];
        }
        throw error;
      }
    });
  }

  async resumo(days: number): Promise<Dict> {
    const data = await this.get(`resumo?dias=${Math.min(Math.max(1, days), MAX_DAYS)}`, TTL_RESUMO_S);
    if (!isDict(data) || !isDict(data.totais) || !Array.isArray(data.maisVendidos)) {
      throw new HubError("resposta inesperada do site");
    }
    return data;
  }

  async names(): Promise<Record<string, number>> {
    const data = await this.get(`${SITE}/assets/sprites/nomes.json`, TTL_NAMES_S);
    if (!isDict(data)) throw new HubError("resposta inesperada do site");
    return Object.fromEntries(Object.entries(data).filter((entry): entry is [string, number] => isInt(entry[1])));
  }

  async sprite(species: number): Promise<Buffer | null> {
    const hit = this._sprites.get(species);
    if (hit !== undefined && (hit !== null || monotonic() - (this._spriteAt.get(species) ?? 0) < 600)) return hit;
    const key = `species/${pyInt(species)}.png`;
    const onDisk = diskCache.readBuf(key); // a folha da espécie não muda: vale para sempre
    if (onDisk) {
      this._sprites.set(species, onDisk.data);
      this._spriteAt.set(species, monotonic());
      return onDisk.data;
    }
    let body: Buffer | null = null;
    try {
      const response = await httpRequest(`${SITE}/assets/sprites/${pyInt(species)}.png`, {
        timeout: TIMEOUT_S, signal: AbortSignal.timeout(TIMEOUT_S * 1000), headers: { "User-Agent": "Tavern" },
      });
      if (response.status === 200 && response.headers["content-type"]?.includes("image")) body = response.body;
    } catch (error) {
      throw new HubError(tx(tm.semSprite, { nome: String(error.name) }), { cause: error });
    }
    if (this._sprites.size >= SPRITES_MAX) this._sprites.delete(this._sprites.keys().next().value!);
    const result = body && body.length > 0 && body.length < 200_000 ? body : null;
    this._sprites.set(species, result);
    this._spriteAt.set(species, monotonic());
    if (result) diskCache.writeBuf(key, result);
    return result;
  }

  /** Arquivo de vendas da espécie (ver `_precos`). */
  async precos(nome: string): Promise<unknown | null> {
    return _precos(this, nome);
  }

  async serie(name: string, moeda: string, days: number): Promise<Dict> {
    if (!Object.hasOwn(MOEDA, moeda)) throw new Error(`moeda inválida: ${moeda}`);
    const query = new URLSearchParams({ nome: name, moeda: MOEDA[moeda], dias: String(Math.min(Math.max(1, days), MAX_DAYS)) });
    const data = await this.get(`serie?${query}`, TTL_SERIE_S);
    if (!isDict(data) || !Array.isArray(data.pontos)) throw new HubError("resposta inesperada do site");
    return data;
  }
}

/** Vendas parecidas de uma espécie (não shiny, últimos 30 dias): o arquivo estático do site. null = sem arquivo. */
export async function _precos(hub: HubClient, nome: string): Promise<unknown | null> {
  const slug = arquivoDaEspecie(nome);
  if (!slug) return null;
  try {
    return await hub.get(`${SITE}${ARQUIVOS.pasta}/${slug}.json`, TTL_PRECOS_S);
  } catch (e) {
    if (e instanceof HubError && e.status === 404) return null;
    throw e;
  }
}

// Grupos de onde cada coisa vem (pokeidleguide.io, js/mercado/itens.js): item pelo nome, Pokémon pela espécie.
const G_OUTLAND = /\b(Boss Token|Key Fragment|Shiny Stone Fragment|Bicycle Fragment)\b/i;
const G_CHEFE = /\b(TM Disk Piece|Mega Stone Fragment|Mega Shiny Stone Fragment)\b/i;
const G_PEDRA = /\bStone$/i;
const G_CASA = /\b(House|Bicycle|Skin)\b/i;
export const GROUPS = { outland: "Outland", chefe: "Chefes", pedra: "Pedras de evolução", casa: "Casas, bikes e skins", mega: "Megas" } as const;
export type GroupId = keyof typeof GROUPS;

export function groupOf(name: string, kind: "item" | "pokemon", species: number | null = null): GroupId | null {
  const n = String(name ?? "");
  if (kind === "pokemon") {
    if (species != null && species >= OUTLAND_MIN) return "outland";
    return /^(✨\s*)?Mega\b/.test(n) ? "mega" : null;
  }
  if (G_CHEFE.test(n)) return "chefe"; // antes de Outland: "Mega Shiny Stone Fragment" contém "Shiny Stone Fragment"
  if (G_OUTLAND.test(n)) return "outland";
  if (G_PEDRA.test(n)) return "pedra";
  if (G_CASA.test(n)) return "casa";
  return null;
}

/** Variação do índice de preços de cada categoria no período (100 = primeiro dia). */
export function _inflation(r: Dict) {
  const out: Dict = {};
  const keys: [string, string][] = [["itensOuro", "itemsGold"], ["itensGema", "itemsOrb"], ["pokemon", "pokemon"], ["shinys", "shiny"]];
  for (const [src, dst] of keys) {
    const pts: unknown[] = r.inflacao?.[src] || [];
    const points = pts.flatMap((p) => (isDict(p) && _num(p.indice) !== null && p.dia ? [{ day: String(p.dia), index: p.indice as number, count: pyInt(p.coisas || 0) }] : []));
    out[dst] = points.length >= 2 && points[0].index
      ? { change: pyRound((points.at(-1)!.index / points[0].index - 1) * 100, 1), points, tracked: points.at(-1)!.count }
      : null;
  }
  return out;
}

export function _num(value: unknown): number | null {
  return isNum(value) ? value : null;
}

export function _kind(cat: unknown): "item" | "pokemon" {
  return cat === "item" ? "item" : "pokemon";
}

export function _index(r: Dict, moeda: string) {
  const pts: unknown[] = r.inflacao?.[moeda === "gold" ? "itensOuro" : "itensGema"] || [];
  const points = pts.flatMap(p => isDict(p) && _num(p.indice) !== null && p.dia ? [{ day: p.dia, index: p.indice }] : []);
  if (points.length < 2 || !points[0].index) return null;
  return { points, change: pyRound((points.at(-1)!.index / points[0].index - 1) * 100, 1) };
}

export function _change(g: Dict): number | null {
  const value = _num(g.variacao);
  return value === null ? null : pyRound(value * 100, 1);
}

/** Resumo do site -> mesmo formato que market-stats.overview devolve. */
export function normalize(r: Dict, prev: Dict | null, moeda: string, period: string, days: number,
  looks: Record<string, number>, iconOf: (name: string) => string | null, nowMs: number,
  species: Record<string, number> | null = null, looksSp: Record<number, number> | null = null) {
  if (!Object.hasOwn(MOEDA, moeda)) throw new Error(`moeda inválida: ${moeda}`);
  const mo = MOEDA[moeda];
  const spriteOf = (name: string): [number | null, number | null] => {
    const sp = species && Object.hasOwn(species, name) ? species[name] : null;
    const look = Object.hasOwn(looks, name) ? looks[name] : null;
    return [look || (sp ? looksSp?.[sp] ?? null : null), sp];
  };

  const trend = new Map<string, Dict>();
  const trendKey = (name: unknown, kind: string, shiny: boolean) => JSON.stringify([name, kind, shiny]);
  for (const g of r.tendencias?.todas || []) {
    if (isDict(g) && g.moeda === mo) trend.set(trendKey(g.nome, _kind(g.categoria), g.categoria === "shiny"), g);
  }

  const spark = (t: Dict) => (t.serie || []).filter((x: unknown) => _num(x) !== null).slice(-14);
  const groups = (r.maisVendidos as unknown[]).flatMap(g => {
    if (!isDict(g) || g.moeda !== mo) return [];
    const name = String(g.nome || "").trim();
    if (!name) return [];
    const cat = String(g.categoria || "item");
    const kind = _kind(cat);
    const shiny = cat === "shiny";
    const t = trend.get(trendKey(name, kind, shiny)) ?? {};
    const sales = pyInt(g.vendas || t.vendas || 0);
    const [look, sp] = kind === "pokemon" ? spriteOf(name) : [null, null];
    return [{ name, kind, shiny, look, species: sp, icon: kind === "item" ? iconOf(name) : null, group: groupOf(name, kind, sp), sales,
      units: pyInt(g.unidades || sales), volume: pyRound(_num(g.volume) || 0),
      typical: _num(g.mediana), low: _num(g.p25), high: _num(g.p75),
      change: sales >= MOVER_MIN_SALES ? _change(t) : null, spark: spark(t) }];
  });

  function movers(key: string) {
    const out = [];
    for (const g of r.tendencias?.[key] || []) {
      if (!isDict(g) || g.moeda !== mo || pyInt(g.vendas || 0) < MOVER_MIN_SALES) continue;
      const name = String(g.nome || "").trim();
      if (!name) continue;
      const cat = String(g.categoria || "item");
      const kind = _kind(cat);
      const [look, sp] = kind === "pokemon" ? spriteOf(name) : [null, null];
      const sales = pyInt(g.vendas || 0);
      out.push({ name, kind, shiny: cat === "shiny", look, species: sp, icon: kind === "item" ? iconOf(name) : null,
        group: groupOf(name, kind, sp), sales, units: sales, volume: 0, typical: _num(g.depois), before: _num(g.antes),
        low: null, high: null, change: _change(g), spark: spark(g) });
    }
    return out.slice(0, TOP_MOVERS);
  }

  /** Todas as tendências da moeda (mediana da 1ª metade × 2ª metade do período), com vendas suficientes. */
  const trends = [...trend.values()]
    .filter((g) => pyInt(g.vendas || 0) >= MOVER_MIN_SALES && _num(g.depois) !== null && String(g.nome || "").trim())
    .sort((a, b) => pyInt(b.vendas || 0) - pyInt(a.vendas || 0))
    .slice(0, TOP_TRENDS)
    .map((g) => {
      const name = String(g.nome).trim();
      const kind = _kind(g.categoria);
      const [look, sp] = kind === "pokemon" ? spriteOf(name) : [null, null];
      return { name, kind, shiny: g.categoria === "shiny", look, species: sp, icon: kind === "item" ? iconOf(name) : null,
        group: groupOf(name, kind, sp), sales: pyInt(g.vendas || 0), units: pyInt(g.vendas || 0), volume: 0,
        typical: _num(g.depois), before: _num(g.antes), low: null, high: null, change: _change(g), spark: spark(g) };
    });

  const shinySales = moeda === "orb"
    ? ((r.shinys || []) as unknown[]).flatMap((x) => {
      if (!isDict(x) || x.moeda !== "gema" || !_num(x.unit)) return [];
      const name = String(x.nome || "").replace(/^✨\s*/, "").trim();
      const [look, sp] = spriteOf(name);
      return [{ name, at: _num(x.em), level: _num(x.nivel), price: x.unit as number, nota: _num(x.nota), potencia: _num(x.potencia),
        seller: x.vendedor ?? null, buyer: x.comprador ?? null, look, species: sp }];
    }).slice(0, SHINY_SALES)
    : [];

  const t = r.totais;
  const p = prev?.totais || {};
  const key = moeda === "gold" ? "ouro" : "gema";
  const prevSales = truthy(prev) ? pyInt(p.vendas || 0) - pyInt(t.vendas || 0) : 0;
  const prevVolume = truthy(prev) ? pyInt(p[key] || 0) - pyInt(t[key] || 0) : 0;
  const cov = r.cobertura || {};
  return { source: "hub", priceKind: "median", moeda, period, days, now: nowMs,
    coverage: { first: cov.ws?.min ?? null, last: cov.ws?.max ?? null, count: pyInt(cov.total || 0) },
    totals: { sales: pyInt(t.vendas || 0), volume: pyRound(_num(t[key]) || 0),
      prevSales: Math.max(prevSales, 0), prevVolume: Math.max(prevVolume, 0) },
    series: [], hourly: false, index: _index(r, moeda), hours: [],
    groups: groups.slice(0, TOP_GROUPS), up: movers("sobem"), down: movers("caem"),
    trends, inflation: _inflation(r), shinySales };
}

export function normalizeSerie(s: Dict) {
  const points: unknown[] = s.pontos || [];
  return points.flatMap(p => {
    if (!isDict(p) || !p.dia || _num(p.mediana) === null) return [];
    return [{ k: p.dia, sales: pyInt(p.vendas || 0), units: pyInt(p.unidades || 0),
      volume: pyRound(_num(p.volume) || 0), avg: pyRound(p.mediana, 2),
      min: pyRound(_num(p.p25) || p.mediana, 2), max: pyRound(_num(p.p75) || p.mediana, 2) }];
  });
}
