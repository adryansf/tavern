import { plainBox, pyInt, sum, type Dict } from "@tavern/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as ms from "../src/market-stats.ts";
import { Store } from "../src/store.ts";

const NOW = 1_795_000_000_000;
const H = 3_600_000;
let store: Store;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  store = new Store(":memory:", plainBox);
});

afterEach(() => {
  store._db.close();
  vi.useRealTimers();
});

function sale(id: number, hoursAgo: number, overrides: Dict = {}): Dict {
  return { id, em: NOW - pyInt(hoursAgo * H), tipo: "item", moeda: "gold", bruto: 100,
    descricao: "2× Fire Stone", ficha: null, ...overrides };
}

function poke(id: number, hoursAgo: number, price = 1000, shiny = false): Dict {
  return sale(id, hoursAgo, { tipo: "pokemon", bruto: price, descricao: "Garchomp Nv 50",
    ficha: { nome: "Garchomp", shiny, speciesId: 445, ivTotal: 120, level: 50, looktype: 60445 } });
}

test("parses sales and rejects malformed rows or unsupported kinds", () => {
  expect(ms.parseSale(sale(1, 0))).toEqual([1, NOW, "item", "gold", 100, 2, "Fire Stone", null, 0, null, null, null]);
  const p = ms.parseSale(poke(2, 0, 1000, true))!;
  expect(p.slice(2, 9)).toEqual(["pokemon", "gold", 1000, 1, "Garchomp", 445, 1]);
  expect(p.slice(9)).toEqual([120, 50, 60445]);
  expect(ms.parseSale(sale(3, 0, { descricao: "Sun Stone" }))?.slice(5, 7)).toEqual([1, "Sun Stone"]);
  expect(ms.parseSale(sale(4, 0, { tipo: "deposito" }))).toBeNull();
  expect(ms.parseSale(sale(5, 0, { moeda: null }))).toBeNull();
  expect(ms.parseSale({ id: 1 })).toBeNull();
});

test("store deduplicates sales and remembers the last ID", () => {
  const rows = [10, 11].map(i => ms.parseSale(sale(i, 1))!);
  expect(store.addSales(rows)).toBe(2);
  expect(store.addSales(rows)).toBe(0);
  expect(store.lastSaleId()).toBe(11);
});

function fakeService(ids: number[], repeatLast = false) {
  return { history: vi.fn(async (_mode: string, page: number) => {
    const pageIds = ids.slice(page * 2, page * 2 + 2);
    const chunk = !pageIds.length && repeatLast ? ids.slice(-2) : pageIds;
    return { rows: chunk.map(i => sale(i, 1)), hasMore: null };
  }) };
}

test("collection stops at a known ID", async () => {
  const svc = fakeService([9, 8, 7, 6, 5, 4]);
  expect(await ms.collect(svc, store)).toBe(6);
  expect(svc.history).toHaveBeenCalledTimes(4);
  const next = fakeService([12, 11, 10, 9, 8, 7, 6, 5]);
  expect(await ms.collect(next, store)).toBe(3);
  expect(next.history).toHaveBeenCalledTimes(2);
  expect(await ms.collect(fakeService([12, 11]), store)).toBe(0);
});

test("collection stops when the game repeats a page", async () => {
  const svc = fakeService([5, 4, 3, 2], true);
  await ms.collect(svc, store);
  expect(svc.history.mock.calls.length).toBeLessThanOrEqual(4);
  expect(store.lastSaleId()).toBe(5);
});

test("overview ranks prices and movers", () => {
  const rows: ms.Sale[] = [];
  const add = (row: Dict) => rows.push(ms.parseSale({ ...row, id: rows.length + 1 })!);
  for (let i = 0; i < 4; i++) add(sale(0, 10, { bruto: 200 }));
  for (let i = 0; i < 4; i++) add(sale(0, 30));
  for (let i = 0; i < 3; i++) add(sale(0, 5, { bruto: 50, descricao: "1× Moon Stone" }));
  for (let i = 0; i < 3; i++) add(sale(0, 40, { descricao: "1× Moon Stone" }));
  add(sale(0, 5, { bruto: 999, moeda: "orb" }));
  add(poke(0, 3, 5000));
  add(poke(0, 4, 9000, true));
  store.addSales(rows);
  const o = ms.overview(store, "gold", "24h", NOW);
  expect(o.totals.sales).toBe(9);
  expect(o.coverage.count).toBe(rows.length);
  const fire = o.groups.find(g => g.name === "Fire Stone")!;
  expect(fire).toMatchObject({ sales: 4, units: 8, typical: 100, kind: "item" });
  expect([o.hourly, o.source, o.groups[0].sales]).toEqual([true, "local", 4]);
  expect(o.groups.filter(g => g.kind === "pokemon").map(g => [g.name, g.shiny]))
    .toEqual([["Garchomp", false], ["Garchomp", true]]);
  expect(sum(o.hours.map(h => h.sales))).toBe(9);
  expect(o.hoursFrom).not.toBeNull();
  expect(o.hoursFrom!).toBeGreaterThanOrEqual(NOW - 48 * H);
  expect(o.groups.every(g => g.sales)).toBe(true);
  const o7 = ms.overview(store, "gold", "7d", NOW);
  expect(o7.groups.find(g => g.name === "Fire Stone")?.sales).toBe(8);
  expect(o7.hourly).toBe(false);
  expect(fire.change).toBe(100);
  expect(o.up.map(g => g.name)).toEqual(["Fire Stone"]);
  expect(o.down.map(g => g.name)).toEqual(["Moon Stone"]);
  expect(o.down[0].change).toBe(-50);
});

test("detail includes a price series for the requested group", () => {
  store.addSales([1, 2, 30].map((h, i) => ms.parseSale(sale(i + 1, h, { bruto: 100 * (i + 2) }))!));
  const d = ms.detail(store, "item", "Fire Stone", false, "gold", "7d", NOW);
  expect(sum(d.points.map(p => p.sales))).toBe(3);
  expect(d.hourly).toBe(false);
  expect(d.points.every(p => p.avg && p.min <= p.avg && p.avg <= p.max)).toBe(true);
  expect(ms.detail(store, "item", "Nada", false, "gold", "7d", NOW).points).toEqual([]);
});
