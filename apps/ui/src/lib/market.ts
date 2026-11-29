import { call } from "./admin";
import { PRECO_MIN, liquidoVenda } from "./marketFees";
import { type StrMsg, msgs, tr } from "./i18n";

export { PRECO_MIN };

export type Moeda = "gold" | "orb";
export const MOEDA_LABEL: Record<Moeda, StrMsg> = {
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  orb: { pt: "Gemas", en: "Gems", es: "Gemas" },
};

export type Deal = "barato" | "justo" | "caro" | null;

export interface MarketItem {
  id: number;
  name: string;
  category: string;
  icon: string | null;
  rare?: boolean;
  ads: number;
  units: number;
  minGold: number | null;
  minOrb: number | null;
  avgGold?: number | null;
  avgOrb?: number | null;
  soldGold?: number | null;
  soldOrb?: number | null;
  dealGold?: Deal;
  dealOrb?: Deal;
  fav: boolean;
}
export interface Overview {
  ts: number;
  days: number;
  items: MarketItem[];
  online: number[];
}

export interface Ficha {
  nome?: string;
  level?: number;
  shiny?: boolean;
  speciesId?: number;
  tipo?: string;
  icone?: string;
  categoria?: string;
  tipos?: string[];
  ivTotal?: number;
  potencia?: number;
  quality?: number;
  poder?: number;
  looktype?: number;
  [k: string]: unknown;
}
export interface Listing {
  id: number;
  vendedor: string;
  vendedorId?: number;
  tipo: "item" | "pokemon";
  itemId: number | null;
  pokemonId: number | null;
  qtd: number;
  preco: number;
  moeda: Moeda;
  ficha?: Ficha;
  estado?: string;
  criadoEm?: number;
  compravelEm?: number;
  expiraEm?: number | null;
  dias?: number | null;
}
export interface ItemListings {
  itemId: number;
  moeda: Moeda;
  item: { id: number; name: string; icon: string | null; category: string };
  now: number;
  listings: Listing[];
  avg: number | null;
}
export interface Vitrine {
  now: number;
  total: number | null;
  page: number;
  perPage: number | null;
  listings: Listing[];
}
export interface TapeRow {
  tipo?: string;
  descricao?: string;
  bruto?: number;
  moeda?: Moeda;
  em?: number;
  vendedor?: string;
  comprador?: string;
  anterior?: number | null;
  usdt?: number;
  rede?: string;
  status?: string;
  itemId?: number;
  itemIcon?: string | null;
  qtd?: number;
  ficha?: Ficha;
}
export interface Tape {
  mode: string;
  page: number;
  total: number | null;
  rows: TapeRow[];
  hasMore?: boolean | null;
}
export interface SalesPoint {
  day: string;
  avg: number;
  units: number;
  sales: number;
}
export interface FloorPoint {
  ts: number;
  minGold: number | null;
  minOrb: number | null;
  ads: number;
  units: number;
}
export interface Wallet {
  account: number;
  nick: string;
  balance: number | null;
  prices: { compra?: number; saque?: number; minimo?: number };
  withdrawals: { orbs: number; usdt: number; status: string; recusado?: boolean; motivoRecusa?: string; criadoEm?: number; tentadoEm?: number }[];
  ledger: { motivo: string; delta: number; saldo: number; em?: number; ts?: number }[];
  withdrawLocked: { motivo?: string } | null;
}
export interface RuleSpec {
  target: "item" | "pokemon";
  item_id?: number | null;
  name?: string;
  busca?: string;
  elemento?: string;
  so_shiny?: boolean;
  so_p5?: boolean;
  iv_min?: number | null;
  nivel_min?: number | null;
  moeda: Moeda;
  max_price: number;
  below_avg_pct: number;
  /** Contas que compram (sniper). */
  account_ids?: number[];
  qty_max?: number;
  budget_daily?: number;
  poll_s?: number;
}
export interface Rule {
  id: number;
  kind: "alert" | "snipe";
  enabled: boolean;
  spec: RuleSpec;
  label: string;
  spentToday: number;
  lastFire: number | null;
}
export interface LogRow {
  id: number;
  ts: number;
  accountId: number | null;
  ruleId: number | null;
  status: string;
  text: string;
}
export interface BuyResult {
  status: "comprado" | "perdeu_sorteio" | "recusado" | "timeout";
  detail?: string;
  total?: number;
}

// ------------------------------------------------------------------ vitrine (filtros do jogo)
export const RANGE_KEYS = [
  "nivelMin", "nivelMax", "potenciaMin", "potenciaMax", "qualidadeMin", "qualidadeMax", "notaMin", "notaMax", "precoMin", "precoMax",
  "ivHpMin", "ivHpMax", "ivAtkMin", "ivAtkMax", "ivDefMin", "ivDefMax", "ivSpAtkMin", "ivSpAtkMax", "ivSpDefMin", "ivSpDefMax", "ivSpdMin", "ivSpdMax",
] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
export type Criterio = "nota" | "iv" | "qualidade" | "potencia" | "nivel" | "refino" | "ivHp" | "ivAtk" | "ivDef" | "ivSpAtk" | "ivSpDef" | "ivSpd";
export type VitrineQuery = {
  moeda: Moeda;
  ordem: string;
  busca: string;
  elementos?: string[];
  tiposUnidos?: boolean;
  criterios?: Criterio[];
  pagina: number;
  soShiny?: boolean;
  soP5?: boolean;
  soMega?: boolean;
  soLendario?: boolean;
  soTmElemental?: boolean;
  soTmAoe?: boolean;
  semOutland?: boolean;
  account?: number;
} & Partial<Record<RangeKey, number | null>>;

// ------------------------------------------------------------------ precificar
export type MoedaHub = "ouro" | "gema";
export interface PriceInput {
  name?: string;
  speciesId?: number | null;
  shiny: boolean;
  level?: number | null;
  potencia?: number | null;
  quality?: number | null;
  ivs?: Record<string, number> | null;
  nota?: number | null;
  nef?: number | null;
  meta?: boolean;
  raro?: number;
}
export interface PriceRange {
  n: number;
  nOutliers?: number;
  faixa?: [number, number];
  mediana?: number | null;
  media?: number | null;
  min?: number | null;
  max?: number | null;
  outliers?: { unit: number; nota: number | null; nivel: number | null; potencia: number | null; em: number | null }[];
}
export interface HubSale {
  nivel: number | null;
  nota: number | null;
  potencia: number | null;
  iv: number | null;
  qualidade: number | null;
  unit: number;
  moeda: MoedaHub;
  em: number;
}
export interface Potencial {
  notaAtual: number | null;
  notaFinal: number | null;
  nef: number | null;
  forma: string | null;
  estagiosAbaixo: number;
  mega: boolean;
  opcoes: { nome: string; passos: number; nota: number | null }[];
}
export type PriceQuote = { name: string; hubError: string | null; potencial: Potencial | null } & (
  | {
      kind: "shiny";
      nef: number | null;
      nefSource: "digitada" | "calculada" | null;
      shiny: { linhas: { rotulo: string; detalhe: string; gemas: number }[]; total: number; flutuacao: number; faixa: { min: number; max: number }; net: number; netMin: number; netMax: number };
    }
  | {
      kind: "market";
      nota: number | null;
      notaSource: "digitada" | "calculada" | null;
      hasFile: boolean;
      ate: number | null;
      stale: boolean;
      dias: number;
      market: {
        modo: "nota" | "caracteristicas" | "nivel" | "especie";
        janela: number | null;
        faixaNivel: [number, number] | null;
        vendasEspecie: number;
        comparaveis: HubSale[];
        nComparaveis: number;
        notaMedianaEspecie: number | null;
        moeda: Record<MoedaHub, PriceRange>;
        net: Record<MoedaHub, number | null>;
      };
    }
);
export interface CandidateSheet {
  id: number;
  speciesId: number;
  nome: string | null;
  looktype: number | null;
  level: number;
  shiny: boolean;
  quality: number;
  potencia: number;
  ivs: Record<string, number>;
  refino: Record<string, number>;
  stats: Record<string, number>;
  tmAoe: boolean;
}

// ------------------------------------------------------------------ análise do mercado
export type StatsPeriod = "24h" | "7d" | "30d";
export interface StatsGroup {
  name: string;
  kind: "item" | "pokemon";
  shiny: boolean;
  look: number | null;
  /** id da espécie, para a imagem quando o painel ainda não viu o looktype */
  species?: number | null;
  icon?: string | null;
  /** de onde vem (pokeidleguide.io): outland, chefe, pedra, casa ou mega */
  group?: GroupId | null;
  /** mediana da 1ª metade do período (tendências) */
  before?: number | null;
  sales: number;
  units: number;
  volume: number;
  /** preço típico por unidade: mediana (site) ou média (coletor do painel) */
  typical: number | null;
  /** faixa do meio das vendas (25% a 75%) ou, no coletor, do menor ao maior preço */
  low: number | null;
  high: number | null;
  /** variação do preço contra o período anterior (%), só com vendas suficientes */
  change: number | null;
  spark: number[];
}
export interface StatsBucket {
  k: string;
  sales: number;
  volume: number;
  itemVolume: number;
  pokemonVolume: number;
}
export interface MarketStats {
  /** hub = pokeidleguide.io (semanas de histórico); local = coletor do painel */
  source: "hub" | "local";
  priceKind: "median" | "avg";
  hubDown?: boolean;
  moeda: Moeda;
  period: StatsPeriod;
  days: number;
  now: number;
  coverage: { first: number | null; last: number | null; count: number };
  totals: { sales: number; volume: number; prevSales: number; prevVolume: number };
  series: StatsBucket[];
  hourly: boolean;
  /** índice de preços dos itens (100 = início do período) */
  index: { points: { day: string; index: number }[]; change: number } | null;
  hours: { h: number; sales: number; volume: number }[];
  /** desde quando o painel tem vendas para calcular os horários (null = nenhuma) */
  hoursFrom: number | null;
  groups: StatsGroup[];
  up: StatsGroup[];
  down: StatsGroup[];
  /** só com o site: todas as tendências da moeda (com vendas suficientes) */
  trends?: StatsGroup[];
  inflation?: Partial<Record<"itemsGold" | "itemsOrb" | "pokemon" | "shiny", { change: number; points: { day: string; index: number; count: number }[]; tracked: number } | null>>;
  shinySales?: { name: string; at: number | null; level: number | null; price: number; nota: number | null; potencia: number | null; seller: string | null; buyer: string | null; look: number | null; species: number | null }[];
}
export type GroupId = "outland" | "chefe" | "pedra" | "casa" | "mega";
export const GROUP_LABEL: Record<GroupId, StrMsg> = {
  outland: { pt: "Outland", en: "Outland", es: "Outland" },
  chefe: { pt: "Chefes", en: "Bosses", es: "Jefes" },
  pedra: { pt: "Pedras de evolução", en: "Evolution stones", es: "Piedras de evolución" },
  casa: { pt: "Casas, bikes e skins", en: "Houses, bikes and skins", es: "Casas, bicis y skins" },
  mega: { pt: "Megas", en: "Megas", es: "Megas" },
};
export interface StatsDetail {
  kind: "item" | "pokemon";
  name: string;
  shiny: boolean;
  hourly: boolean;
  source: "hub" | "local";
  points: { k: string; sales: number; units: number; volume: number; avg: number | null; min: number; max: number }[];
}

const qs = (p: Record<string, string | number | boolean | null | undefined>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null && v !== "" && v !== false) u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
};

export const marketApi = {
  pokemonNames: () => call<{ names: { name: string; id: number }[] }>("GET", "/api/market/pokemon-names"),
  overview: (force = false) => call<Overview>("GET", `/api/market/overview${qs({ force })}`),
  item: (itemId: number, moeda: Moeda, account?: number) =>
    call<ItemListings>("GET", `/api/market/item${qs({ itemId, moeda, account })}`),
  vitrine: (p: VitrineQuery) => {
    const { elementos, criterios, tiposUnidos, ...rest } = p;
    return call<Vitrine>("GET", `/api/market/vitrine${qs({ ...rest, elementos: elementos?.join(","), criterios: criterios?.join(","), tiposUnidos: tiposUnidos === false ? "false" : undefined })}`);
  },
  price: (b: PriceInput) => call<PriceQuote>("POST", "/api/market/price", b),
  candidate: (b: { speciesId?: number | null; name?: string; level: number; potencia: number; quality?: number | null; ivs?: Record<string, number> | null; iv?: number | null; shiny: boolean }) =>
    call<CandidateSheet>("POST", "/api/market/vale/candidate", b),
  tape: (p: { mode: string; page: number; tipo: string; moeda: string; itemId?: number | null; busca: string; elemento: string; soShiny: boolean; soP5: boolean; ordem?: string; account?: number }) =>
    call<Tape>("GET", `/api/market/tape${qs(p)}`),
  sales: (itemId: number, moeda: Moeda, account?: number) =>
    call<{ sales: SalesPoint[]; floor: FloorPoint[] }>("GET", `/api/market/sales${qs({ itemId, moeda, account })}`),
  stats: (moeda: Moeda, period: StatsPeriod) => call<MarketStats>("GET", `/api/market/stats${qs({ moeda, period })}`),
  statsDetail: (kind: "item" | "pokemon", name: string, shiny: boolean, moeda: Moeda, period: StatsPeriod) =>
    call<StatsDetail>("GET", `/api/market/stats/detail${qs({ kind, name, shiny, moeda, period })}`),
  mine: (account?: number) => call<{ account: number; now: number; listings: Listing[] }>("GET", `/api/market/mine${qs({ account })}`),
  wallet: (account?: number) => call<Wallet>("GET", `/api/market/wallet${qs({ account })}`),
  log: () => call<{ log: LogRow[] }>("GET", "/api/market/log"),
  setFav: (item_id: number, on: boolean) => call<{ favs: number[] }>("POST", "/api/market/favs", { item_id, on }),
  rules: () => call<{ rules: Rule[]; sniperEnabled: boolean }>("GET", "/api/market/rules"),
  addRule: (kind: "alert" | "snipe", spec: RuleSpec, enabled = true) => call<Rule>("POST", "/api/market/rules", { kind, enabled, ...spec }),
  editRule: (id: number, kind: "alert" | "snipe", spec: RuleSpec, enabled: boolean) =>
    call<Rule>("PUT", `/api/market/rules/${id}`, { kind, enabled, ...spec }),
  toggleRule: (id: number) => call<Rule>("POST", `/api/market/rules/${id}/toggle`),
  deleteRule: (id: number) => call<{ ok: boolean }>("DELETE", `/api/market/rules/${id}`),
  setSniper: (enabled: boolean) => call<{ sniperEnabled: boolean }>("PUT", "/api/market/sniper", { enabled }),
  buy: (b: { listing_id: number; qty: number; price: number; moeda: Moeda; account_id: number }) =>
    call<BuyResult>("POST", "/api/market/buy", b),
};

// ------------------------------------------------------------------ taxas (mesma regra do jogo, ver lib/marketFees.ts)
/** Comissão do vendedor sobre um anúncio de `total`. Gold e itens: 15%. Pokémon em Gemas: 13% até 500, 10% de 501 a
 * 5.000 e 7,5% acima (só sobre a parte de cada faixa), arredondada para cima uma vez só no fim. */
export function marketFee(total: number, moeda: Moeda, tipo: "item" | "pokemon"): number {
  const t = Math.max(0, Math.floor(total));
  return t - liquidoVenda(1, t, moeda, tipo);
}

/** Preço de venda (total) mínimo para o vendedor receber `liquido` — busca simples, o líquido só cresce com o preço. */
export function priceForNet(liquido: number, moeda: Moeda, tipo: "item" | "pokemon"): number {
  let lo = Math.max(1, Math.floor(liquido));
  let hi = lo * 2 + 10;
  while (hi - marketFee(hi, moeda, tipo) < liquido) hi *= 2;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (mid - marketFee(mid, moeda, tipo) >= liquido) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

const mDeal = msgs({
  barato: { pt: "Barato", en: "Cheap", es: "Barato" },
  caro: { pt: "Caro", en: "Pricey", es: "Caro" },
  justo: { pt: "Na média", en: "Average", es: "En la media" },
});
export const dealLabel = (d?: Deal) => (d === "barato" ? tr(mDeal.barato) : d === "caro" ? tr(mDeal.caro) : d === "justo" ? tr(mDeal.justo) : "");

/** Segundos até o anúncio ser liberado para compra (0 = já pode). `drift` = hora do servidor − hora local. */
export const secondsUntil = (ms: number | undefined, drift: number) =>
  ms ? Math.max(0, Math.ceil((ms - (Date.now() + drift)) / 1000)) : 0;

/** Contas de uma regra de sniper. */
export const ruleAccountIds = (s: RuleSpec): number[] => s.account_ids ?? [];
