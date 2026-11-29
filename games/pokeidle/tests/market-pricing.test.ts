/**
 * Regras novas do Mercado: comissão (taxa-mercado.mjs), Precificar (tabela dos Shiny e vendas parecidas com IQR),
 * filtros da vitrine repassados ao jogo, stats do candidato do "Vale a pena?" e os grupos/inflação do resumo do site.
 */
import { describe, expect, it } from "vitest";
import { flipProfit, marketFee, netProceeds, priceForNet } from "../src/market-fees.ts";
import {
  arquivoDaEspecie, faixaDeNivel, faixaDePreco, gemasDaNef, nefNaEscala, precoPeloMercado, precoShiny, priceQuote, quantil,
  vendaDaLinha, vendasDoArquivo, type Venda,
} from "../src/market-pricing.ts";
import { listarFrame } from "../src/market.ts";
import { vitrineParams } from "../src/api/market-api.ts";
import { ivsDoNascimento, statsNoNivel } from "../src/market-vale.ts";
import { _inflation, groupOf } from "../src/market-hub.ts";

describe("comissão do mercado", () => {
  it("item e gold: 15% plano, arredondado para cima", () => {
    expect(marketFee(100, "gold", "item")).toBe(15);
    expect(marketFee(101, "gold", "pokemon")).toBe(16); // 15,15 → 16
    expect(marketFee(1000, "orb", "item")).toBe(150);
    expect(marketFee(0, "orb", "item")).toBe(0);
  });

  it("Pokémon em Gemas: faixas marginais 13% / 10% / 7,5%", () => {
    expect(marketFee(500, "orb", "pokemon")).toBe(65); // 13% de 500
    expect(marketFee(1000, "orb", "pokemon")).toBe(115); // 65 + 10% de 500
    expect(marketFee(5000, "orb", "pokemon")).toBe(515); // 65 + 450
    expect(marketFee(10_000, "orb", "pokemon")).toBe(890); // 515 + 7,5% de 5000 = 375
    expect(marketFee(7, "orb", "pokemon")).toBe(1); // 0,91 → 1 (uma vez só, no fim)
  });

  it("líquido, preço para receber e lucro de revenda", () => {
    expect(netProceeds(10_000, "orb", "pokemon")).toBe(9110);
    expect(netProceeds(2, "gold", "item")).toBe(1); // o preço mínimo (2) ainda rende 1
    const p = priceForNet(9110, "orb", "pokemon");
    expect(p).toBe(10_000);
    expect(netProceeds(p - 1, "orb", "pokemon")).toBeLessThan(9110);
    const f = flipProfit(800, 1000, "gold", "item");
    expect(f).toMatchObject({ net: 850, fee: 150, profit: 50 });
    expect(f.roi).toBeCloseTo(0.0625);
    expect(netProceeds(f.breakEven, "gold", "item")).toBeGreaterThanOrEqual(800);
    expect(netProceeds(f.breakEven - 1, "gold", "item")).toBeLessThan(800);
  });
});

const venda = (unit: number, kw: Partial<Venda> = {}): Venda => ({ nivel: 100, nota: 4, potencia: 1, iv: 100, qualidade: 1.2, unit, moeda: "ouro", em: 0, ...kw });

describe("precificar: vendas parecidas", () => {
  it("nome do arquivo da espécie", () => {
    expect(arquivoDaEspecie("Mr. Mime")).toBe("mr-mime");
    expect(arquivoDaEspecie("✨ Nidoran♀")).toBe("nidoran-f");
    expect(arquivoDaEspecie("Flabébé")).toBe("flabebe");
  });

  it("linha compacta do arquivo", () => {
    expect(vendaDaLinha([80, 3.5, 1, 121, null, 38_000_000, "o", 10])).toEqual({ nivel: 80, nota: 3.5, potencia: 1, iv: 121, qualidade: null, unit: 38_000_000, moeda: "ouro", em: 600_000 });
    expect(vendaDaLinha([1, 2])).toBeNull();
    const f = vendasDoArquivo({ especie: "Charizard", vendas: [[80, 3.5, 1, 121, null, 10, "g", 2], "lixo"] });
    expect(f.vendas).toHaveLength(1);
    expect(f.vendas[0].moeda).toBe("gema");
    expect(f.ate).toBe(120_000);
  });

  it("quantil com interpolação", () => {
    expect(quantil([], 0.5)).toBeNull();
    expect(quantil([10], 0.25)).toBe(10);
    expect(quantil([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75);
  });

  it("faixa P25–P75 com IQR e preço absurdo à parte", () => {
    const f = faixaDePreco([100, 110, 120, 130, 140, 10_000].map((u) => venda(u)));
    expect(f.n).toBe(6);
    expect(f.nOutliers).toBe(1);
    expect(f.outliers?.[0].unit).toBe(10_000);
    expect(f.faixa).toEqual([112.5, 137.5]);
    expect(f.mediana).toBe(120);
    expect(f.max).toBe(140);
    // poucas vendas: mínimo e máximo, sem cortar nada
    expect(faixaDePreco([venda(5), venda(500)])).toMatchObject({ faixa: [5, 500], nOutliers: 0 });
    expect(faixaDePreco([])).toEqual({ n: 0 });
  });

  it("faixa de nível tem pelo menos ±50", () => {
    expect(faixaDeNivel(10, 1.25)).toEqual([1, 60]);
    expect(faixaDeNivel(1000, 1.25)).toEqual([800, 1250]);
  });

  it("janelas abrem passo a passo até juntar 6 vendas", () => {
    // 2 vendas na janela de ±8%, mais 4 só a ±12%: o 1º passo não basta e o 2º fecha com 6
    const vendas = [4.0, 4.1, 4.42, 4.44, 3.6, 3.58, 6].map((n, i) => venda(100 + i, { nota: n }));
    const r = precoPeloMercado(vendas, { nota: 4, nivel: 100 });
    expect(r.modo).toBe("nota");
    expect(r.janela).toBe(0.12);
    expect(r.comparaveis).toHaveLength(6);
    expect(r.vendasEspecie).toBe(7);
    expect(r.moeda.ouro.n).toBe(6);
    expect(r.moeda.gema.n).toBe(0);
  });

  it("sem nota usa as características; sem nada, a espécie inteira", () => {
    const vendas = [venda(10, { nota: null, potencia: 3 }), venda(20, { nota: null, potencia: 3 }), venda(99, { nota: null, potencia: 1 })];
    const r = precoPeloMercado(vendas, { potencia: 3, nivel: 100 });
    expect(r.modo).toBe("caracteristicas");
    expect(r.comparaveis.map((v) => v.unit)).toEqual([10, 20]);
    expect(precoPeloMercado(vendas).modo).toBe("especie");
    // nível muito longe de tudo: cai para "só o nível", depois espécie
    expect(precoPeloMercado(vendas, { nivel: 5000 }).modo).toBe("especie");
  });
});

describe("precificar: tabela dos Shiny", () => {
  it("NEF por faixa e topo", () => {
    expect(gemasDaNef(5000)).toBe(3000);
    expect(gemasDaNef(6999)).toBe(13000);
    expect(gemasDaNef(7200)).toBe(20000);
    expect(gemasDaNef(7500)).toBe(26000);
    expect(nefNaEscala(7.5)).toBe(7500);
    expect(nefNaEscala(7500)).toBe(7500);
    expect(nefNaEscala(null)).toBeNull();
  });

  it("linha a linha com IVs, nível, estágios e faixa", () => {
    const r = precoShiny({ nef: 7500, ivs: { hp: 29, atk: 32, def: 10, spAtk: 1, spDef: 1, speed: 31 }, nivel: 1100, estagiosAbaixo: 1, meta: true, raro: 0 });
    const by = Object.fromEntries(r.linhas.map((l) => [l.rotulo, l.gemas]));
    expect(by["Shiny"]).toBe(2000);
    expect(by["Nota na evolução final"]).toBe(26000);
    expect(by["IV de Atk"]).toBe(5000);
    expect(by["IV de HP"]).toBe(3000);
    expect(by["IV de Speed"]).toBe(2000);
    expect(by["IV perfeito (32)"]).toBe(3000);
    expect(by["Pokémon meta"]).toBe(5000);
    expect(by["Nível"]).toBe(300);
    expect(by["Ainda evolui"]).toBe(-1000);
    expect(r.total).toBe(2000 + 26000 + 5000 + 3000 + 2000 + 3000 + 5000 + 300 - 1000);
    expect(r.flutuacao).toBe(5000);
    expect(r.faixa).toEqual({ min: r.total - 5000, max: r.total + 5000 });
  });

  it("cotação: shiny com NEF digitada e não shiny sem arquivo", () => {
    const s = priceQuote({ shiny: true, nef: 6.2, level: 10 }, null, new Map(), null, 0);
    expect(s.kind).toBe("shiny");
    if (s.kind === "shiny") {
      expect(s.nef).toBe(6200);
      expect(s.nefSource).toBe("digitada");
      expect(s.shiny.total).toBe(2000 + 8000);
      expect(s.shiny.net).toBe(netProceeds(10_000, "orb", "pokemon"));
    }
    const m = priceQuote({ shiny: false, level: 100, nota: 4 }, null, new Map(), { vendas: [[100, 4, 1, 100, 1, 50, "g", 1], [110, 4.1, 1, 100, 1, 70, "g", 2]] }, 10 * 86_400_000);
    expect(m.kind).toBe("market");
    if (m.kind === "market") {
      expect(m.market.moeda.gema.n).toBe(2);
      expect(m.market.net.gema).toBe(netProceeds(60, "orb", "pokemon"));
      expect(m.stale).toBe(true);
    }
  });
});

describe("vitrine: filtros repassados ao jogo", () => {
  it("quadro igual ao do cliente do jogo", () => {
    const f = listarFrame({ moeda: "orb", ordem: "caros", elemento: "fire", elementos: ["WATER"], tiposUnidos: false, criterios: ["nota", "xx", "iv"],
      soMega: true, semOutland: true, nivelMin: 100, qualidadeMax: 1.5, ivAtkMin: 30, precoMax: "", pagina: 2, especieId: 6 });
    expect(f).toMatchObject({ t: "market.listar", tipo: "pokemon", moeda: "orb", ordem: "caros", elementos: ["WATER", "FIRE"], tiposUnidos: false,
      criterios: ["nota", "iv"], soMega: true, semOutland: true, soLendario: false, nivelMin: 100, qualidadeMax: 1.5, ivAtkMin: 30,
      precoMax: "", nivelMax: "", pagina: 2, especieId: 6 });
    // item: filtros de Pokémon ficam vazios
    const i = listarFrame({ tipo: "item", soShiny: true, nivelMin: 5, elementos: ["FIRE"] });
    expect(i).toMatchObject({ tipo: "item", soShiny: false, nivelMin: "", elementos: [] });
    expect(() => listarFrame({ moeda: "xp" })).toThrow();
  });

  it("query da rota → opções do listar", () => {
    const base = { moeda: "gold", ordem: "baratos", busca: " pika ", elemento: "", elementos: "fire,WATER", tiposUnidos: true, criterios: "nota",
      pagina: 0, soShiny: true, soP5: false, soMega: false, soLendario: true, soTmElemental: false, soTmAoe: true, semOutland: false,
      especieId: null, ivMin: null, nivelMin: 10, nivelMax: 200, notaMin: 3.5 };
    const p = vitrineParams(base) as Record<string, unknown>;
    expect(p).toMatchObject({ busca: "pika", elementos: ["FIRE", "WATER"], criterios: ["nota"], soLendario: true, soTmAoe: true,
      nivelMin: 10, nivelMax: 200, notaMin: 3.5, notaMax: "", ivSpdMin: "" });
    expect(listarFrame(p)).toMatchObject({ elementos: ["FIRE", "WATER"], nivelMin: 10, notaMin: 3.5, soLendario: true });
    expect(vitrineParams({ ...base, elementos: "LAVA" })).toBe("elemento inválido");
    expect(vitrineParams({ ...base, criterios: "sorte" })).toBe("critério inválido");
    expect(vitrineParams({ ...base, nivelMin: 300 })).toMatch(/faixa inválida/);
  });
});

describe("vale a pena: stats do candidato", () => {
  const ESP = { pokeId: 4, name: "Charmander", baseHp: 39, baseAtk: 52, baseDef: 43, baseSpAtk: 60, baseSpDef: 50, baseSpeed: 65 };
  it("IVs pelo total repartido ou pelos seis", () => {
    expect(Object.values(ivsDoNascimento({ iv: 96 }))).toEqual([16, 16, 16, 16, 16, 16]);
    expect(ivsDoNascimento({ ivs: { hp: 40, atk: 0, def: 5, spAtk: 5, spDef: 5, speed: 5 } })).toMatchObject({ hp: 32, atk: 1 });
  });
  it("stats crescem em linha reta com o nível", () => {
    const n = { ivs: { hp: 10, atk: 20, def: 10, spAtk: 10, spDef: 10, speed: 10 }, qualidade: 1, potencia: 1 };
    const s100 = statsNoNivel(ESP, n, 100);
    expect(s100.atk).toBe(52 + 40);
    expect(s100.hp).toBe(39 + 20);
    expect(statsNoNivel(ESP, n, 200).atk).toBe(2 * 92);
    expect(statsNoNivel(ESP, { ...n, shiny: true }, 100).atk).toBe(3 * 92);
  });
});

describe("resumo do site: grupos e inflação", () => {
  it("grupos pelo nome ou pela espécie", () => {
    expect(groupOf("Mega Shiny Stone Fragment", "item")).toBe("chefe");
    expect(groupOf("Bronze Boss Token", "item")).toBe("outland");
    expect(groupOf("Fire Stone", "item")).toBe("pedra");
    expect(groupOf("Beach House", "item")).toBe("casa");
    expect(groupOf("Rare Candy", "item")).toBeNull();
    expect(groupOf("Mega Charizard X", "pokemon")).toBe("mega");
    expect(groupOf("Algo", "pokemon", 13025)).toBe("outland");
  });
  it("inflação por categoria", () => {
    const r = _inflation({ inflacao: { itensOuro: [{ dia: "a", indice: 100, coisas: 3 }, { dia: "b", indice: 110, coisas: 4 }], pokemon: [{ dia: "a", indice: 100 }] } });
    expect(r.itemsGold).toMatchObject({ change: 10, tracked: 4 });
    expect(r.pokemon).toBeNull();
    expect(r.shiny).toBeNull();
  });
});
