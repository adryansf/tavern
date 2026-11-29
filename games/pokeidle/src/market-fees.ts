/**
 * Comissão do Mercado do jogo (porte de shared/taxa-mercado.mjs do cliente do pokeidle.io).
 *
 * - Item: 15% fixo, em qualquer moeda.
 * - Pokémon em Gemas: faixas marginais — 13% até 500, 10% de 501 a 5.000 e 7,5% acima (cada faixa só sobre a sua parte),
 *   arredondada para cima uma vez só, no fim.
 * - Pokémon em Gold: 15%.
 * Preço mínimo por unidade: 2 (ceil(1 / (1 − 15%))).
 */
export type FeeMoeda = "gold" | "orb";
export type FeeTipo = "item" | "pokemon";

export const FAIXAS_ORB = [
  { ate: 500, bp: 1300 },
  { ate: 5_000, bp: 1000 },
  { ate: Infinity, bp: 750 },
] as const;
export const TAXA_PLANA_BP = 1500;
export const PRECO_MIN = 2;

/** Comissão (na moeda da venda) descontada de um anúncio de `total` (quantidade × preço). */
export function marketFee(total: number, moeda: FeeMoeda, tipo: FeeTipo): number {
  const t = Math.max(0, Math.floor(total));
  if (!t) return 0;
  if (moeda !== "orb" || tipo !== "pokemon") return Math.min(t, Math.ceil((t * TAXA_PLANA_BP) / 10_000));
  let bp = 0;
  let prev = 0;
  for (const f of FAIXAS_ORB) {
    const top = Math.min(t, f.ate);
    if (top > prev) bp += (top - prev) * f.bp;
    prev = f.ate;
    if (t <= f.ate) break;
  }
  return Math.min(t, Math.ceil(bp / 10_000));
}

/** Quanto o vendedor recebe de fato (o total menos a comissão). */
export function netProceeds(total: number, moeda: FeeMoeda, tipo: FeeTipo): number {
  const t = Math.max(0, Math.floor(total));
  return t - marketFee(t, moeda, tipo);
}

/** O menor total que rende pelo menos `liquido` para o vendedor (o líquido só cresce com o preço). */
export function priceForNet(liquido: number, moeda: FeeMoeda, tipo: FeeTipo): number {
  const want = Math.max(0, Math.ceil(liquido));
  if (!want) return 0;
  let lo = want;
  let hi = want * 2 + 10;
  while (netProceeds(hi, moeda, tipo) < want) hi *= 2;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (netProceeds(mid, moeda, tipo) >= want) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Lucro de revender: o líquido da venda menos o que se pagou (null sem custo). */
export function flipProfit(buyTotal: number, sellTotal: number, moeda: FeeMoeda, tipo: FeeTipo) {
  const net = netProceeds(sellTotal, moeda, tipo);
  const profit = net - Math.floor(buyTotal);
  return { net, fee: sellTotal - net, profit, roi: buyTotal > 0 ? profit / buyTotal : null, breakEven: priceForNet(buyTotal, moeda, tipo) };
}
