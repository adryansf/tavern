/**
 * Análise do mercado: guarda as vendas do servidor inteiro e resume por período.
 *
 * O jogo só entrega o histórico global das últimas ~1,3 hora (30 vendas por página, id crescente e único), então
 * um coletor lê as páginas novas a cada minuto, para no último id já gravado e guarda tudo no SQLite. Os resumos
 * (mais vendidos, preço médio, altas e quedas, volume por dia e por hora) saem de consultas sobre essa tabela.
 * O dia vale em horário de Brasília, como o do jogo.
 */
import { isDict, isInt, monotonic, now, pyFloat, pyInt, pyRound, sorted, truthy, type Dict } from "@tavern/core";

export const FUSO_S = 3 * 3600;
/** Dia do jogo (AAAA-MM-DD, horário de Brasília) de um instante em segundos: o mesmo das consultas por dia abaixo. */
export const gameDayKey = (seconds: number): string => new Date((seconds - FUSO_S) * 1000).toISOString().slice(0, 10);
export const MAX_PAGES = 60; // a profundidade real do jogo é ~40 páginas; passou disso, é laço
export const MOVER_MIN_SALES = 3;
export const TOP_N = 60;
export const PERIODS: Record<string, number> = { "24h": 1, "7d": 7, "30d": 30 };
export const _QTY = /^\s*([\d.,]+)\s*[×x]\s*(.+?)\s*$/;

export type Sale = [id: number, ts: number, kind: string, moeda: string, price: number, qty: number,
  name: string, species: number | null, shiny: number, iv: number | null, level: number | null, look: number | null];

interface SalesReader {
  salesQuery(sql: string, params: Record<string, string | number>): Dict[];
}

interface SalesWriter {
  lastSaleId(): number;
  addSales(rows: Sale[]): number;
}

interface HistoryService {
  history(scope: string, page: number, options: Dict): Promise<Dict>;
}

export function parseSale(row: unknown): Sale | null {
  if (!isDict(row)) return null;
  const sid = pyInt(row.id, NaN);
  const ts = pyInt(row.em, NaN);
  const price = pyFloat(row.bruto, NaN);
  const { moeda, tipo } = row;
  if ([sid, ts, price].some(Number.isNaN) || (moeda !== "gold" && moeda !== "orb") || price < 0) return null;
  if (tipo === "pokemon") {
    const f = isDict(row.ficha) ? row.ficha : {};
    const name = String(f.nome || String(row.descricao || "").replace(/\s+Nv\s*\d+\s*$/, "")).trim();
    if (!name) return null;
    const shiny = truthy(f.shiny);
    return [sid, ts, tipo, moeda, price, 1, name, f.speciesId ?? null, shiny ? 1 : 0,
      f.ivTotal ?? null, f.level ?? null, ((shiny ? f.lookShiny : null) || f.looktype) ?? null];
  }
  if (tipo === "item") {
    const desc = String(row.descricao || "");
    const m = _QTY.exec(desc);
    const qty = m ? Math.max(1, pyInt(m[1].replace(/[.,]/g, ""), 1)) : 1;
    const name = (m?.[2] ?? desc).trim();
    if (!name) return null;
    return [sid, ts, tipo, moeda, price, qty, name, null, 0, null, null, null];
  }
  return null;
}

/** Lê as vendas novas do histórico global e grava. Devolve quantas linhas entraram. */
export async function collect(svc: HistoryService, store: SalesWriter): Promise<number> {
  const last = store.lastSaleId();
  let added = 0;
  let prevFirst: number | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await svc.history("global", page, {});
    const rows: unknown[] = res.rows || [];
    const ids = rows.flatMap(row => isDict(row) && isInt(row.id) ? [row.id] : []);
    if (!ids.length || ids[0] === prevFirst) break; // página vazia ou repetida
    prevFirst = ids[0];
    added += store.addSales(rows.map(parseSale).filter((p): p is Sale => p !== null && p[0] > last));
    if (Math.min(...ids) <= last || res.hasMore === false) break;
  }
  return added;
}

export function _bucket(days: number): [string, number] {
  if (days <= 1) return [`strftime('%Y-%m-%d %H:00', ts/1000 - ${FUSO_S}, 'unixepoch')`, 3600];
  return [`strftime('%Y-%m-%d', ts/1000 - ${FUSO_S}, 'unixepoch')`, 86400];
}

export function _pct(cur: number | null, prev: number | null): number | null {
  return cur && prev ? pyRound((cur - prev) / prev * 100, 1) : null;
}

export function _groups(store: SalesReader, kind: string, moeda: string, since: number, prevSince: number) {
  const rows = store.salesQuery(`
    SELECT name, shiny, MAX(look) look, MAX(species) species,
           SUM(CASE WHEN ts>=:s THEN 1 ELSE 0 END) sales,
           SUM(CASE WHEN ts>=:s THEN qty ELSE 0 END) units,
           SUM(CASE WHEN ts>=:s THEN price ELSE 0 END) volume,
           MIN(CASE WHEN ts>=:s THEN price*1.0/qty END) mn,
           MAX(CASE WHEN ts>=:s THEN price*1.0/qty END) mx,
           SUM(CASE WHEN ts<:s THEN 1 ELSE 0 END) psales,
           SUM(CASE WHEN ts<:s THEN qty ELSE 0 END) punits,
           SUM(CASE WHEN ts<:s THEN price ELSE 0 END) pvolume
    FROM market_sales WHERE kind=:k AND moeda=:m AND ts>=:p GROUP BY name, shiny`,
    { s: since, p: prevSince, k: kind, m: moeda });
  return rows.map(r => {
    const avg = r.units ? r.volume / r.units : null;
    const pavg = r.punits ? r.pvolume / r.punits : null;
    return { name: r.name, kind, shiny: Boolean(r.shiny), look: r.look, species: r.species, icon: null,
      sales: r.sales, units: r.units, volume: pyRound(r.volume), typical: avg ? pyRound(avg, 2) : null,
      low: r.mn == null ? null : pyRound(r.mn, 2), high: r.mx == null ? null : pyRound(r.mx, 2),
      change: r.sales >= MOVER_MIN_SALES && r.psales >= MOVER_MIN_SALES ? _pct(avg, pavg) : null, spark: [] };
  });
}

export function hoursOfDay(store: SalesReader, moeda: string, since: number) {
  return store.salesQuery(`SELECT CAST(strftime('%H', ts/1000 - ${FUSO_S}, 'unixepoch') AS INTEGER) h,
    COUNT(*) sales, SUM(price) volume FROM market_sales WHERE moeda=:m AND ts>=:s GROUP BY h ORDER BY h`,
    { m: moeda, s: since }).map(r => ({ h: r.h, sales: r.sales, volume: pyRound(r.volume) }));
}

export function hoursFrom(store: SalesReader, since: number): number | null {
  return store.salesQuery("SELECT MIN(ts) a FROM market_sales WHERE ts>=:s", { s: since })[0].a;
}

export let _LOOKS: [number, Record<string, number>] = [0, {}];

export function looks(store: SalesReader): Record<string, number> {
  if (monotonic() - _LOOKS[0] < 600 && truthy(_LOOKS[1])) return _LOOKS[1];
  const rows = store.salesQuery("SELECT name, MAX(look) look FROM market_sales WHERE kind='pokemon' AND shiny=0 AND look IS NOT NULL GROUP BY name", {});
  _LOOKS = [monotonic(), Object.fromEntries(rows.map(r => [r.name, r.look]))];
  return _LOOKS[1];
}

export function looksBySpecies(store: SalesReader): Record<number, number> {
  const rows = store.salesQuery("SELECT species, MAX(look) look FROM market_sales " +
    "WHERE kind='pokemon' AND shiny=0 AND look IS NOT NULL AND species IS NOT NULL GROUP BY species", {});
  return Object.fromEntries(rows.map(r => [pyInt(r.species), r.look]));
}

export function overview(store: SalesReader, moeda: string, period: string, nowMs: number | null = null) {
  const days = Object.hasOwn(PERIODS, period) ? PERIODS[period] : 7;
  const nowValue = nowMs ?? pyInt(now() * 1000);
  const span = days * 86_400_000;
  const since = nowValue - span;
  const prevSince = nowValue - 2 * span;
  const [bucket] = _bucket(days);

  const cov = store.salesQuery("SELECT MIN(ts) a, MAX(ts) b, COUNT(*) n FROM market_sales", {})[0];
  const tot = store.salesQuery(`
    SELECT SUM(CASE WHEN ts>=:s THEN 1 ELSE 0 END) sales, SUM(CASE WHEN ts>=:s THEN price ELSE 0 END) volume,
           SUM(CASE WHEN ts<:s THEN 1 ELSE 0 END) psales, SUM(CASE WHEN ts<:s THEN price ELSE 0 END) pvolume
    FROM market_sales WHERE moeda=:m AND ts>=:p`, { s: since, p: prevSince, m: moeda })[0];
  const series = store.salesQuery(`SELECT ${bucket} k, kind, COUNT(*) sales, SUM(price) volume FROM market_sales
    WHERE moeda=:m AND ts>=:s GROUP BY k, kind ORDER BY k`, { m: moeda, s: since });
  const byKey = new Map<string, { k: string; sales: number; volume: number; itemVolume: number; pokemonVolume: number }>();
  for (const r of series) {
    const point = byKey.get(r.k) ?? { k: r.k, sales: 0, volume: 0, itemVolume: 0, pokemonVolume: 0 };
    point.sales += r.sales;
    point.volume += pyRound(r.volume);
    point[r.kind === "item" ? "itemVolume" : "pokemonVolume"] += pyRound(r.volume);
    byKey.set(r.k, point);
  }

  const items = _groups(store, "item", moeda, since, prevSince);
  const mons = _groups(store, "pokemon", moeda, since, prevSince);
  const all = [...items, ...mons];
  const moved = sorted(all.filter(g => g.change !== null), g => g.change!);
  return { source: "local", priceKind: "avg", moeda, period, days, now: nowValue,
    coverage: { first: cov.a, last: cov.b, count: cov.n },
    totals: { sales: tot.sales || 0, volume: pyRound(tot.volume || 0),
      prevSales: tot.psales || 0, prevVolume: pyRound(tot.pvolume || 0) },
    series: [...byKey.values()], hourly: days <= 1, index: null,
    hours: hoursOfDay(store, moeda, since), hoursFrom: hoursFrom(store, since),
    groups: sorted(all.filter(g => g.sales), g => -g.sales).slice(0, TOP_N),
    up: moved.toReversed().filter(g => g.change! > 0).slice(0, 6),
    down: moved.filter(g => g.change! < 0).slice(0, 6) };
}

export function detail(store: SalesReader, kind: string, name: string, shiny: boolean, moeda: string, period: string,
  nowMs: number | null = null) {
  const days = Object.hasOwn(PERIODS, period) ? PERIODS[period] : 7;
  const nowValue = nowMs ?? pyInt(now() * 1000);
  const [bucket] = _bucket(days);
  const rows = store.salesQuery(`
    SELECT ${bucket} k, COUNT(*) sales, SUM(qty) units, SUM(price) volume,
           MIN(price*1.0/qty) mn, MAX(price*1.0/qty) mx
    FROM market_sales WHERE kind=:k AND name=:n AND shiny=:sh AND moeda=:m AND ts>=:s GROUP BY k ORDER BY k`,
    { k: kind, n: name, sh: shiny ? 1 : 0, m: moeda, s: nowValue - days * 86_400_000 });
  return { kind, name, shiny, moeda, period, hourly: days <= 1,
    points: rows.map(r => ({ k: r.k, sales: r.sales, units: r.units, volume: pyRound(r.volume),
      avg: r.units ? pyRound(r.volume / r.units, 2) : null, min: pyRound(r.mn, 2), max: pyRound(r.mx, 2) })) };
}
