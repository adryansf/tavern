import { monotonic } from "@tavern/core";
import { expect, test, vi } from "vitest";
import * as mh from "../src/market-hub.ts";

const RESUMO = {
  "dias": 7,
  "diasComDados": 7,
  "totais": {
    "vendas": 1000,
    "ouro": 5000000,
    "gema": 900
  },
  "maisVendidos": [
    {
      "nome": "Earth Stone",
      "moeda": "ouro",
      "categoria": "item",
      "vendas": 600,
      "unidades": 3000,
      "volume": 3000000,
      "mediana": 1000.0,
      "p25": 900.0,
      "p75": 1100.0
    },
    {
      "nome": "Furious Scizor",
      "moeda": "gema",
      "categoria": "pokemon",
      "vendas": 50,
      "unidades": 50,
      "volume": 500,
      "mediana": 10,
      "p25": 9,
      "p75": 15
    },
    {
      "nome": "Earth Stone",
      "moeda": "gema",
      "categoria": "item",
      "vendas": 5,
      "unidades": 5,
      "volume": 50,
      "mediana": 10,
      "p25": 9,
      "p75": 11
    }
  ],
  "tendencias": {
    "sobem": [
      {
        "nome": "Fire Stone",
        "moeda": "ouro",
        "categoria": "item",
        "antes": 100,
        "depois": 150,
        "variacao": 0.5,
        "vendas": 40,
        "serie": [
          100,
          110,
          150
        ]
      },
      {
        "nome": "Raro",
        "moeda": "ouro",
        "categoria": "item",
        "antes": 1,
        "depois": 9,
        "variacao": 8,
        "vendas": 2,
        "serie": []
      }
    ],
    "caem": [
      {
        "nome": "Sun Stone",
        "moeda": "ouro",
        "categoria": "item",
        "antes": 200,
        "depois": 100,
        "variacao": -0.5,
        "vendas": 30,
        "serie": [
          200,
          150,
          100
        ]
      }
    ],
    "todas": [
      {
        "nome": "Earth Stone",
        "moeda": "ouro",
        "categoria": "item",
        "antes": 1000,
        "depois": 1100,
        "variacao": 0.1,
        "vendas": 600,
        "serie": [
          1000,
          1050,
          1100
        ]
      }
    ]
  },
  "inflacao": {
    "itensOuro": [
      {
        "dia": "2026-11-14",
        "indice": 100,
        "coisas": 20
      },
      {
        "dia": "2026-11-20",
        "indice": 105.5,
        "coisas": 20
      }
    ],
    "itensGema": []
  },
  "cobertura": {
    "ws": {
      "min": 1000,
      "max": 2000
    },
    "total": 1670000
  }
};
const PREV = {
  "totais": {
    "vendas": 1800,
    "ouro": 8000000,
    "gema": 1500
  }
};

test("normalizes the guide's gold totals, medians, trends and coverage", () => {
  const o = mh.normalize(RESUMO, PREV, "gold", "7d", 7, { "Furious Scizor": 60212 }, n => `icon:${n}`, 5);
  expect([o.source, o.priceKind, o.hourly]).toEqual(["hub", "median", false]);
  expect(o.totals).toEqual({ sales: 1000, volume: 5_000_000, prevSales: 800, prevVolume: 3_000_000 });
  expect(o.groups.map(g => g.name)).toEqual(["Earth Stone"]);
  expect(o.groups[0]).toMatchObject({ typical: 1000, low: 900, high: 1100, icon: "icon:Earth Stone",
    change: 10, spark: [1000, 1050, 1100] });
  expect(o.up.map(g => g.name)).toEqual(["Fire Stone"]);
  expect([o.up[0].change, o.down[0].change]).toEqual([50, -50]);
  expect(o.index?.change).toBe(5.5);
  expect(o.coverage.count).toBe(1_670_000);
});

test("normalizes gem sales when some series are missing", () => {
  const o = mh.normalize(RESUMO, null, "orb", "30d", 30, { "Furious Scizor": 60212 }, () => null, 5);
  expect(o.totals).toMatchObject({ volume: 900, prevSales: 0 });
  expect(o.groups.find(g => g.name === "Furious Scizor")).toMatchObject({ kind: "pokemon", look: 60212, icon: null });
  expect(o.index).toBeNull();
});

test("uses the species ID when only the guide knows the sprite", () => {
  const names = { "Furious Scizor": 2050, "Earth Stone": 1 };
  const o = mh.normalize(RESUMO, null, "orb", "7d", 7, {}, () => null, 5, names, { 2050: 60212 });
  expect(o.groups.find(g => g.name === "Furious Scizor")).toMatchObject({ species: 2050, look: 60212 });
  const o2 = mh.normalize(RESUMO, null, "orb", "7d", 7, {}, () => null, 5, names, {});
  expect(o2.groups.find(g => g.name === "Furious Scizor")).toMatchObject({ species: 2050, look: null });
  expect(o2.groups.at(-1)?.species).toBeNull();
});

test("remembers cached and missing sprites", async () => {
  const hub = new mh.HubClient();
  hub._sprites.set(7, Buffer.from("png"));
  expect(await hub.sprite(7)).toEqual(Buffer.from("png"));
  hub._sprites.set(8, null);
  hub._spriteAt.set(8, monotonic());
  expect(await hub.sprite(8)).toBeNull();
});

test("skips bad series points", () => {
  const pts = mh.normalizeSerie({ pontos: [{ dia: "2026-11-01", mediana: 10, p25: 8, p75: 12, vendas: 3, unidades: 5, volume: 50 },
    { dia: "2026-11-02" }, "x"] });
  expect(pts).toEqual([{ k: "2026-11-01", sales: 3, units: 5, volume: 50, avg: 10, min: 8, max: 12 }]);
});

test("caches and falls back to stale responses", async () => {
  const hub = new mh.HubClient();
  const fetch = vi.spyOn(hub, "_fetch").mockResolvedValue(RESUMO);
  const [a, b] = await Promise.all([hub.resumo(7), hub.resumo(7)]);
  expect(a).toBe(b);
  expect(fetch).toHaveBeenCalledTimes(1);
  await hub.resumo(7);
  expect(fetch).toHaveBeenCalledTimes(1);
  for (const [key, [at, data]] of hub._cache) hub._cache.set(key, [at - 10_000, data]);
  fetch.mockRejectedValue(new mh.HubError("fora"));
  expect(await hub.resumo(7)).toBe(RESUMO);
  await expect(hub.resumo(30)).rejects.toBeInstanceOf(mh.HubError);
});

test("rejects unexpected response shapes", async () => {
  const hub = new mh.HubClient();
  vi.spyOn(hub, "_fetch").mockResolvedValue({ oi: 1 });
  await expect(hub.resumo(7)).rejects.toBeInstanceOf(mh.HubError);
});
