/**
 * Taxas do mercado do jogo (porte de shared/taxa-mercado.mjs do cliente do pokeidle.io).
 * - Item: 15% fixo, em qualquer moeda.
 * - Pokémon em Gemas (orb): faixas marginais — 13% até 500, 10% de 500 a 5000, 7,5% acima.
 * - Pokémon em coins (gold): 15% (o servidor pode mudar: `taxaGoldPct`).
 */
export type Moeda = "gold" | "orb";
export type Tipo = "item" | "pokemon";

const FAIXAS_ORB = [
  { ate: 500, bp: 1300 },
  { ate: 5000, bp: 1000 },
  { ate: Infinity, bp: 750 },
];
const TAXA_ITEM_BP = 1500;

/** Taxa em Gemas descontada de uma venda de `total` Gemas. */
export function taxaOrb(total: number, tipo: Tipo): number {
  const t = Math.max(0, Math.floor(total));
  if (tipo !== "pokemon") return Math.min(t, Math.ceil((t * TAXA_ITEM_BP) / 10000));
  let bp = 0;
  let prev = 0;
  for (const f of FAIXAS_ORB) {
    const fatia = Math.max(0, Math.min(t, f.ate) - prev);
    bp += fatia * f.bp;
    prev = f.ate;
    if (t <= f.ate) break;
  }
  return Math.min(t, Math.ceil(bp / 10000));
}

/** Quanto o vendedor recebe de fato por `qtd` × `preco`. */
export function liquidoVenda(qtd: number, preco: number, moeda: Moeda, tipo: Tipo, taxaGoldPct = 15): number {
  const total = Math.max(0, Math.floor(qtd) * Math.floor(preco));
  if (moeda === "orb") return total - taxaOrb(total, tipo);
  return Math.floor(total * (1 - taxaGoldPct / 100));
}

/** Preço mínimo por unidade aceito pelo jogo (ceil(1 / (1 - 15%)) = 2). */
export const PRECO_MIN = 2;
