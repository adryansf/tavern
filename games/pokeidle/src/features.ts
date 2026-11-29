/**
 * Recursos extras por conta: Auto-venda do Depot, avisos de eventos, Banco (envio de coins),
 * anúncios no Mercado, Prey diário, repetição do Boss, Oferenda e Sacrifício.
 *
 * Tudo que mexe em dinheiro ou destrói pokémon só sai por pedido do usuário no painel (nunca automático).
 * O que roda sozinho é só a Auto-venda (no próprio jogo, ligada pelo usuário) e o Prey diário (opt-in),
 * que usa apenas a roletada GRÁTIS do dia — nunca as pagas.
 */
import {
  createLogger,
  floorDiv,
  fmtThousands,
  isDict,
  monotonic,
  msgs,
  Mutex,
  now,
  pyFloat,
  pyInt,
  pyRound,
  sleep,
  TimeoutError,
  tx,
  withTimeout,
  type Dict,
  type Msg,
} from "@tavern/core";
import type { AccountConfig } from "./config.ts";
import { POKEMON_NAMES } from "./data/game-data.ts";
import type { HuntSession } from "./hunt.ts";
import { BLUE, GOLD, GREEN } from "./notify.ts";

const log = createLogger("features");

const m = msgs({
  // motivos de bloqueio da Oferenda/Sacrifício
  travado: { pt: "coleção/travado", en: "collection/locked", es: "colección/bloqueado" },
  vitrine: { pt: "vitrine", en: "showcase", es: "vitrina" },
  protegido: { pt: "protegido pelo jogo", en: "protected by the game", es: "protegido por el juego" },
  ativo: { pt: "ativo", en: "active", es: "activo" },
  naEquipe: { pt: "na equipe", en: "in the team", es: "en el equipo" },
  inicial: { pt: "inicial", en: "starter", es: "inicial" },
  seguraItem: { pt: "segura item", en: "holds an item", es: "lleva un objeto" },
  refinado: { pt: "refinado", en: "refined", es: "refinado" },
  temTm: { pt: "tem TM", en: "has a TM", es: "tiene TM" },
  skin: { pt: "veste skin", en: "wears a skin", es: "lleva skin" },
  formaEspecial: { pt: "forma especial", en: "special form", es: "forma especial" },
  lendario: { pt: "lendário/mítico", en: "legendary/mythical", es: "legendario/mítico" },
  // feed de eventos e avisos
  autoVendaOn: { pt: "Auto-venda do Depot ligada", en: "Depot auto-sell on", es: "Venta automática del Depot activada" },
  autoVendaOff: { pt: "Auto-venda do Depot desligada", en: "Depot auto-sell off", es: "Venta automática del Depot desactivada" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  anuncio: { pt: "anúncio", en: "listing", es: "anuncio" },
  vendeu: { pt: "Vendeu {desc} — recebeu {valor} {moeda}", en: "Sold {desc} — received {valor} {moeda}", es: "Vendió {desc} — recibió {valor} {moeda}" },
  vendeuAviso: {
    pt: "💰 Vendeu **{desc}** no mercado — recebeu **{valor} {moeda}**.",
    en: "💰 Sold **{desc}** on the market — received **{valor} {moeda}**.",
    es: "💰 Vendió **{desc}** en el mercado — recibió **{valor} {moeda}**.",
  },
  expirou: { pt: "Anúncio vencido: {desc} voltou para você", en: "Listing expired: {desc} came back to you", es: "Anuncio vencido: {desc} volvió a ti" },
  expirouAviso: {
    pt: "⌛ Anúncio vencido: **{desc}** voltou para você.",
    en: "⌛ Listing expired: **{desc}** came back to you.",
    es: "⌛ Anuncio vencido: **{desc}** volvió a ti.",
  },
  devolvido: { pt: "Anúncio devolvido: {desc}", en: "Listing returned: {desc}", es: "Anuncio devuelto: {desc}" },
  criado: { pt: "Anúncio criado: {desc}", en: "Listing created: {desc}", es: "Anuncio creado: {desc}" },
  cancelado: { pt: "Anúncio removido do mercado", en: "Listing removed from the market", es: "Anuncio retirado del mercado" },
  estendido: { pt: "Anúncio estendido: {desc}", en: "Listing extended: {desc}", es: "Anuncio extendido: {desc}" },
  ovo: { pt: "O ovo chocou: {nome}{shiny}!", en: "The egg hatched: {nome}{shiny}!", es: "El huevo eclosionó: {nome}{shiny}!" },
  ovoAviso: { pt: "🥚 O ovo chocou: **{nome}**{shiny}!", en: "🥚 The egg hatched: **{nome}**{shiny}!", es: "🥚 El huevo eclosionó: **{nome}**{shiny}!" },
  bossEntrou: { pt: "Entrou na arena de {nome}", en: "Entered the {nome} arena", es: "Entró en la arena de {nome}" },
  nada: { pt: "nada", en: "nothing", es: "nada" },
  bossMorto: { pt: "{nome} derrotado! Drops: {txt}", en: "{nome} defeated! Drops: {txt}", es: "¡{nome} derrotado! Drops: {txt}" },
  bossMortoAviso: { pt: "🏆 **{nome}** derrotado!", en: "🏆 **{nome}** defeated!", es: "🏆 ¡**{nome}** derrotado!" },
  oBoss: { pt: "O boss", en: "The boss", es: "El boss" },
  bossPerdeu: { pt: "{nome} venceu — a equipe caiu na arena", en: "{nome} won — the team fell in the arena", es: "{nome} ganó — el equipo cayó en la arena" },
  bossAutoOn: { pt: "Repetição do boss ligada", en: "Boss repeat on", es: "Repetición del boss activada" },
  bossAutoOff: { pt: "Repetição do boss desligada", en: "Boss repeat off", es: "Repetición del boss desactivada" },
  coinsEnviou: {
    pt: "Enviou {valor} coins a {nick} ({liquido} após a taxa)",
    en: "Sent {valor} coins to {nick} ({liquido} after the fee)",
    es: "Envió {valor} coins a {nick} ({liquido} tras la comisión)",
  },
  coinsRecebeu: { pt: "Recebeu {valor} coins de {nick}", en: "Received {valor} coins from {nick}", es: "Recibió {valor} coins de {nick}" },
  oferenda: { pt: "Oferenda girada", en: "Offering spun", es: "Ofrenda girada" },
  sacrificio: { pt: "Sacrifício feito", en: "Sacrifice made", es: "Sacrificio hecho" },
  sacrificioResgate: { pt: "Boost do Sacrifício resgatado", en: "Sacrifice boost claimed", es: "Boost del Sacrificio reclamado" },
  preyEscolheu: { pt: "Prey cartela {n}: {nome} — {bonus} {est}★", en: "Prey card {n}: {nome} — {bonus} {est}★", es: "Prey tarjeta {n}: {nome} — {bonus} {est}★" },
  preyRoletou: { pt: "Prey cartela {n} roletada: {bonus} {est}★", en: "Prey card {n} rolled: {bonus} {est}★", es: "Prey tarjeta {n} girada: {bonus} {est}★" },
  preyManual: {
    pt: "Prey cartela {n}: nenhuma espécie da lista é de uma hunt sua — escolha manual",
    en: "Prey card {n}: no species on the list is from one of your hunts — choose manually",
    es: "Prey tarjeta {n}: ninguna especie de la lista es de una de tus hunts — elige manualmente",
  },
  preyAviso: {
    pt: "🎯 **Prey:** cartela {n} com **{nome}** ({bonus} {est}★).",
    en: "🎯 **Prey:** card {n} with **{nome}** ({bonus} {est}★).",
    es: "🎯 **Prey:** tarjeta {n} con **{nome}** ({bonus} {est}★).",
  },
  // Banco
  contaDestino: { pt: "é a conta de destino", en: "is the destination account", es: "es la cuenta de destino" },
  precisaNivel: { pt: "precisa de nível {n}", en: "needs level {n}", es: "necesita nivel {n}" },
  abaixoMin: {
    pt: "abaixo do mínimo de {min} coins acima da reserva",
    en: "below the minimum of {min} coins above the reserve",
    es: "por debajo del mínimo de {min} coins sobre la reserva",
  },
  nickInvalido: { pt: "Nick de destino inválido.", en: "Invalid destination nick.", es: "Nick de destino no válido." },
  propriaConta: { pt: "O destino é a própria conta.", en: "The destination is this same account.", es: "El destino es la propia cuenta." },
  minEnvio: { pt: "Mínimo de {min} coins por envio.", en: "Minimum of {min} coins per transfer.", es: "Mínimo de {min} coins por envío." },
  contaNivel: { pt: "A conta precisa de nível {n}.", en: "The account needs level {n}.", es: "La cuenta necesita nivel {n}." },
  saldo: { pt: "Saldo insuficiente.", en: "Insufficient balance.", es: "Saldo insuficiente." },
  destinoTimeout: {
    pt: "o jogo não respondeu à consulta do destino",
    en: "the game didn't respond to the destination lookup",
    es: "el juego no respondió a la consulta del destino",
  },
  destinoRecusado: { pt: "destino recusado", en: "destination refused", es: "destino rechazado" },
  outroNick: { pt: "o jogo devolveu outro nick ({nick})", en: "the game returned a different nick ({nick})", es: "el juego devolvió otro nick ({nick})" },
  semNivel: { pt: "{nick} ainda não tem nível {n}", en: "{nick} doesn't have level {n} yet", es: "{nick} todavía no tiene nivel {n}" },
  incerto: {
    pt: "enviado, mas o jogo não confirmou — confira o saldo antes de tentar de novo",
    en: "sent, but the game didn't confirm — check the balance before trying again",
    es: "enviado, pero el juego no confirmó — revisa el saldo antes de intentarlo de nuevo",
  },
  recusado: { pt: "recusado", en: "refused", es: "rechazado" },
  enviouPara: { pt: "Enviou {valor} coins para {nick}", en: "Sent {valor} coins to {nick}", es: "Envió {valor} coins a {nick}" },
  // Mercado
  moedaInvalida: { pt: "Moeda inválida (use gold ou orb).", en: "Invalid currency (use gold or orb).", es: "Moneda no válida (usa gold u orb)." },
  precoMin: { pt: "Preço mínimo: {min}.", en: "Minimum price: {min}.", es: "Precio mínimo: {min}." },
  escolhaItem: { pt: "Escolha o item.", en: "Choose the item.", es: "Elige el objeto." },
  qtdInvalida: {
    pt: "Quantidade inválida: a conta tem {n} livre(s) desse item.",
    en: "Invalid quantity: the account has {n} free of this item.",
    es: "Cantidad no válida: la cuenta tiene {n} libre(s) de este objeto.",
  },
  pkNaoEncontrado: { pt: "Pokémon não encontrado nesta conta.", en: "Pokémon not found on this account.", es: "Pokémon no encontrado en esta cuenta." },
  tireEquipe: {
    pt: "Tire o pokémon da equipe antes de anunciar.",
    en: "Remove the Pokémon from the team before listing it.",
    es: "Quita el pokémon del equipo antes de anunciarlo.",
  },
  inicialNao: { pt: "O inicial não pode ser anunciado.", en: "The starter can't be listed.", es: "El inicial no se puede anunciar." },
  colecao: {
    pt: "Pokémon da Coleção: mova para o Depot antes de anunciar.",
    en: "Collection Pokémon: move it to the Depot before listing it.",
    es: "Pokémon de la Colección: muévelo al Depot antes de anunciarlo.",
  },
  expShare: { pt: "Tire o Exp. Share antes de anunciar.", en: "Remove the Exp. Share before listing.", es: "Quita el Exp. Share antes de anunciar." },
  dias: { pt: "Dias: entre {min} e {max}.", en: "Days: between {min} and {max}.", es: "Días: entre {min} y {max}." },
  estadia: {
    pt: "A estadia custa {custo} coins e a conta não tem saldo.",
    en: "The stay costs {custo} coins and the account doesn't have enough balance.",
    es: "La estadía cuesta {custo} coins y la cuenta no tiene saldo.",
  },
  tipoInvalido: { pt: "Tipo inválido.", en: "Invalid type.", es: "Tipo no válido." },
  limitePk: { pt: "limite de anúncios de pokémon", en: "Pokémon listing limit reached", es: "límite de anuncios de pokémon" },
  // Prey
  cartelaBloq: { pt: "Cartela bloqueada.", en: "Card locked.", es: "Tarjeta bloqueada." },
  roletadaUsada: {
    pt: "A roletada grátis de hoje já foi usada nesta cartela.",
    en: "Today's free roll has already been used on this card.",
    es: "La tirada gratis de hoy ya se usó en esta tarjeta.",
  },
  roleteAntes: { pt: "Faça a roletada grátis antes de escolher.", en: "Do the free roll before choosing.", es: "Haz la tirada gratis antes de elegir." },
  jaEscolhido: {
    pt: "Esta cartela já tem um pokémon escolhido hoje.",
    en: "This card already has a Pokémon chosen today.",
    es: "Esta tarjeta ya tiene un pokémon elegido hoy.",
  },
  foraLista: { pt: "Esse pokémon não está na lista da cartela.", en: "That Pokémon isn't on the card's list.", es: "Ese pokémon no está en la lista de la tarjeta." },
  // Boss
  bossDesconhecido: { pt: "Boss desconhecido.", en: "Unknown boss.", es: "Boss desconocido." },
  nivelTreinador: { pt: "Precisa de nível {n} de treinador.", en: "Requires trainer level {n}.", es: "Necesita nivel {n} de entrenador." },
  faltamItens: { pt: "Faltam itens de entrada.", en: "Missing entry items.", es: "Faltan objetos de entrada." },
  // Oferenda / Sacrifício
  naoEncontrado: { pt: "não encontrado", en: "not found", es: "no encontrado" },
  semPokemon: { pt: "a conta ficaria sem pokémon", en: "the account would be left with no Pokémon", es: "la cuenta se quedaría sin pokémon" },
  escolhaUm: { pt: "Escolha ao menos um pokémon.", en: "Choose at least one Pokémon.", es: "Elige al menos un pokémon." },
  maxPorVez: { pt: "No máximo {n} pokémon por vez.", en: "At most {n} Pokémon at a time.", es: "Como máximo {n} pokémon a la vez." },
  semProtegidos: {
    pt: "O jogo não devolveu a lista de protegidos; nada foi enviado.",
    en: "The game didn't return the protected list; nothing was sent.",
    es: "El juego no devolvió la lista de protegidos; no se envió nada.",
  },
  naoDestruir: {
    pt: "Há pokémon que não podem ser destruídos; nada foi enviado.",
    en: "Some Pokémon can't be destroyed; nothing was sent.",
    es: "Hay pokémon que no se pueden destruir; no se envió nada.",
  },
});

export const FEED_MAX = 60;
export const REPLY_TIMEOUT_S = 8.0;

// ---------------------------------------------------------------- Banco (app.js: TAXA_COINS_AMIGO, MIN_COINS_AMIGO...)
export const BANK_FEE = 0.15; // taxa queimada em cada envio
export const BANK_MIN = 1000; // mínimo de coins por envio
export const BANK_LEVEL_MIN = 10; // CHAT_NIVEL_MIN: os dois lados precisam de nível 10
export const BANK_COOLDOWN_S = 5.0; // ESPERA_AMIGO_MS: espera entre dois envios da mesma conta
export const NICK_OK = /^[a-zA-Z0-9_]{3,16}$/;

/** Math.ceil(valor * 0.15), como o cliente mostra. */
export function bankFee(valor: number): number {
  return -floorDiv(-pyInt(valor) * 15, 100);
}

// ---------------------------------------------------------------- Mercado (shared/taxa-mercado.mjs)
export const MARKET_FEE_GOLD = 0.15;
export const PRICE_MIN_DEFAULT = 2; // PRECO_MIN_GOLD = PRECO_MIN_ORB = ceil(1 / (1 - 0.15))
export const MARKET_DAILY_FEE_DEFAULT = 100_000;
export const MARKET_DAYS_MIN_DEFAULT = 1;
export const MARKET_DAYS_MAX_DEFAULT = 30;
export const VALID_MOEDAS = ["gold", "orb"] as const;

// ---------------------------------------------------------------- Prey (shared/prey.mjs)
export const PREY_CARTELAS = 2;
export const PREY_BONUS = ["dano", "defesa", "captura", "spawn"] as const;
export const PREY_VALOR: Record<string, readonly number[]> = {
  dano: [10, 20, 30, 40, 50],
  defesa: [10, 20, 30, 40, 50],
  captura: [2, 4, 6, 8, 10],
  spawn: [1, 2, 3, 4, 5],
};
export const PREY_BONUS_LABEL: Record<string, Msg> = {
  dano: { pt: "Dano", en: "Damage", es: "Daño" },
  defesa: { pt: "Defensivo", en: "Defensive", es: "Defensivo" },
  captura: { pt: "Capture Boost", en: "Capture Boost", es: "Capture Boost" },
  spawn: { pt: "Spawn", en: "Spawn", es: "Spawn" },
};

/** Rótulo do bônus do Prey no idioma atual ("?" se desconhecido). */
function preyBonusLabel(bonus: unknown): string {
  const l = PREY_BONUS_LABEL[String(bonus ?? "")];
  return l ? tx(l) : "?";
}
export const PREY_RETRY_S = 120.0;
export const PREY_TICK_S = 30.0;
export const PREY_MAX_TRIES = 3;
const _DIA_SHIFT_MS = 3 * 3_600_000; // FUSO_BRASILIA_MS - ANTECIPACAO_SAZONAL_MS = 3h - 6h = -3h -> soma 3h

// ---------------------------------------------------------------- Oferenda / Sacrifício
export const OFERENDA_CASAS = 5;
export const SACRIFICIO_LOTE_MAX = 50;
export const XP_SHARE_HELD_ID = 70050;
export const POTENCIA_MAX = 5;

function _range(start: number, end: number): number[] {
  const out: number[] = [];
  for (let i = start; i < end; i++) out.push(i);
  return out;
}

// Dex nacional dos lendários, míticos e ultra-criaturas (superconjunto do que o jogo trata como especial).
export const LEGENDARY_DEX: ReadonlySet<number> = new Set([
  144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251,
  ..._range(377, 387),
  ..._range(480, 495),
  ..._range(638, 650),
  ..._range(716, 722),
  772, 773,
  ..._range(785, 810),
  ..._range(888, 899),
  905,
  1001, 1002, 1003, 1004, 1007, 1008, 1014, 1015, 1016, 1017, 1024, 1025,
]);

/** chaveDoDiaSazonal (dia-sazonal.mjs): o dia do jogo vira às 18:00 de Brasília. */
export function diaDoPrey(serverMs: number): string {
  return new Date(pyInt(serverMs) + _DIA_SHIFT_MS).toISOString().slice(0, 10);
}

export function _int(v: unknown, def = 0): number {
  return pyInt(v, def);
}

/** Versão enxuta de cartelaValida (prey.mjs). */
export function cartelaValida(c: unknown): Dict | null {
  if (!isDict(c)) return null;
  let lista: number[] | null = null;
  if (Array.isArray(c.lista)) {
    const ids = c.lista.map((x: unknown) => _int(x));
    if (ids.length > 0 && ids.every((i) => i > 0)) {
      lista = [...new Set(ids)];
    }
  }
  let pk: number | null = lista && c.pk !== null && c.pk !== undefined ? _int(c.pk) : null;
  if (pk !== null && lista !== null && !lista.includes(pk)) {
    pk = null;
  }
  const est = _int(c.est);
  const bonusOk = (PREY_BONUS as readonly string[]).includes(String(c.bonus ?? ""));
  const tem = Boolean(lista && lista.length > 0) && bonusOk && est >= 1 && est <= 5;
  const rawN = Array.isArray(c.n) ? c.n : [];
  const n = [0, 1, 2].map((i) => (i < rawN.length ? Math.max(0, _int(rawN[i])) : 0));
  if (!lista && pk === null && !tem && !n.some((x) => x !== 0)) {
    return null;
  }
  return {
    lista,
    pk,
    bonus: tem ? c.bonus : null,
    est: tem ? est : null,
    n,
  };
}

/** preyDoMomento: as cartelas de hoje (as de outro dia contam como vazias). */
export function preyDoMomento(automation: Dict | null | undefined, dia: string): Dict {
  const bruto = (automation ?? {}).prey;
  const vazio = { dia, cartelas: Array<Dict | null>(PREY_CARTELAS).fill(null) };
  if (!isDict(bruto) || bruto.dia !== dia) return vazio;
  const cs = Array.isArray(bruto.cartelas) ? bruto.cartelas : [];
  return {
    dia,
    cartelas: Array.from({ length: PREY_CARTELAS }, (_, i) => (i < cs.length ? cartelaValida(cs[i]) : null)),
  };
}

export function cartelasLiberadas(automation: Dict | null | undefined): number {
  return _int((automation ?? {}).preyCartela2) > 0 ? PREY_CARTELAS : 1;
}

/**
 * Por que este pokémon NUNCA pode ir para a Oferenda/Sacrifício (null = liberado).
 *
 * Regras do cliente (oferenda.mjs motivoForaDoAuto, sacrificio.mjs motivoForaDoSacrificio) somadas às do painel:
 * nada de shiny, coleção/travado, vitrine, equipe, ativo, inicial, item segurado, refino, TM, P5, lendário, formas
 * especiais (só espécies 1..1025 entram) e os protegidos que o jogo devolve em `oferenda.protegidos`.
 */
export function destroyBlockReason(pk: Dict, est: Dict, protegidos: ReadonlySet<number>): string | null {
  const pid = _int(pk.id);
  const auto = isDict(est.automation) ? est.automation : {};
  const travados = new Set<number>(
    (Array.isArray(auto.pokemonTravado) ? auto.pokemonTravado : []).map((x: unknown) => _int(x)),
  );
  const vitrine = new Set<number>(
    (Array.isArray(est.vitrine) ? est.vitrine : []).map((x: unknown) => _int(x)),
  );
  const species = _int(pk.speciesId);
  if (pk.shiny) return "shiny";
  if (travados.has(pid)) return tx(m.travado);
  if (vitrine.has(pid)) return tx(m.vitrine);
  if (protegidos.has(pid)) return tx(m.protegido);
  if (pid === _int(est.activeId, -1)) return tx(m.ativo);
  if (pk.slot !== null && pk.slot !== undefined) return tx(m.naEquipe);
  if (pk.starter) return tx(m.inicial);
  if (pk.heldItemId !== null && pk.heldItemId !== undefined) return tx(m.seguraItem);
  if (
    _int(pk.refinoTotal) > 0 ||
    Object.values(isDict(pk.refino) ? pk.refino : {}).some((v) => _int(v) > 0)
  ) {
    return tx(m.refinado);
  }
  if (pk.tmElemental || pk.tmAoe) return tx(m.temTm);
  if (_int(pk.potencia) >= POTENCIA_MAX) return "P5";
  if (pk.skin || pk.skinId) return tx(m.skin);
  if (species < 1 || species > 1025) return tx(m.formaEspecial);
  if (LEGENDARY_DEX.has(species)) return tx(m.lendario);
  return null;
}

/** Pedido recusado antes de ir ao jogo (mensagem para o painel). */
export class FeatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FeatureError";
  }
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
  done: boolean;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const d: Deferred<T> = {
    promise: null as unknown as Promise<T>,
    done: false,
    resolve: (v: T) => {
      if (d.done) return;
      d.done = true;
      resolve(v);
    },
  };
  d.promise = new Promise<T>((res) => {
    resolve = res;
  });
  return d;
}

class _Waiter {
  pred: (kind: string, obj: Dict) => Dict | null;
  fut: Deferred<Dict>;

  constructor(pred: (kind: string, obj: Dict) => Dict | null) {
    this.pred = pred;
    this.fut = createDeferred<Dict>();
  }
}

export interface FeaturesConnection {
  acc: AccountConfig;
  estado: Dict;
  hunts: Dict[];
  hunt: { session: HuntSession | null };
  mercadoCfg?: Dict;
  bossesJogaveis?: Dict[];
  notifier: {
    send(
      title: string,
      description?: string,
      color?: number,
      fields?: Array<[string, string, boolean]> | null,
      thumbnail?: string | null,
    ): void;
  };
  canSend: boolean;
  sendFrame(frame: Dict): Promise<void>;
  serverNowMs(): number;
}

export interface FeaturesManagerOptions {
  isAutomationPaused?: () => boolean;
}

export interface MarketCreateOptions {
  tipo: string;
  itemId?: number | null;
  pokemonId?: number | null;
  qtd: number;
  preco: number;
  moeda: string;
  dias?: number | null;
}

export interface MarketEditOptions {
  preco?: number | null;
  moeda?: string | null;
  dias?: number | null;
}

/** Um por conta. Recebe todos os frames (handleFrame) e expõe os comandos do painel. */
export class FeaturesManager {
  conn: FeaturesConnection;
  isAutomationPaused: () => boolean;
  feed: Dict[] = [];
  _seq = 0;
  _waiters: _Waiter[] = [];
  _lastBankAt = 0.0;
  _bankLock = new Mutex();
  bankCooldownS = BANK_COOLDOWN_S;
  _preyTries: Map<string, [number, number]> = new Map(); // "dia:cartela:ação" -> [tentativas, último envio]
  _preyWarned: Set<string> = new Set();
  _lastPreyTick = 0.0;
  protegidos: number[] | null = null;

  constructor(conn: FeaturesConnection, opts: FeaturesManagerOptions = {}) {
    this.conn = conn;
    this.isAutomationPaused = opts.isAutomationPaused ?? (() => false);
  }

  // ------------------------------------------------------------------ util
  get nick(): string {
    return this.conn.acc.nick;
  }

  _push(kind: string, text: string, data: Dict = {}): void {
    this._seq += 1;
    this.feed.unshift({ id: this._seq, ts: Math.trunc(now() * 1000), kind, text, ...data });
    if (this.feed.length > FEED_MAX) {
      this.feed.length = FEED_MAX;
    }
  }

  _notify(text: string, color: number, fields: Array<[string, string, boolean]> | null = null): void {
    try {
      this.conn.notifier.send(this.nick, text, color, fields ?? []);
    } catch {
      // aviso é acessório
      log.debug(`[${this.conn.acc.name}] falha ao enfileirar aviso`);
    }
  }

  _automation(): Dict {
    let auto = this.conn.estado.automation;
    if (!isDict(auto)) {
      auto = {};
      this.conn.estado.automation = auto;
    }
    return auto;
  }

  _serverNow(): number {
    let n = 0;
    try {
      n = Math.trunc(this.conn.serverNowMs());
    } catch {
      n = 0;
    }
    return n || Math.trunc(this.conn.estado.servidorAgora || 0) || Math.trunc(now() * 1000);
  }

  /** Envia `frame` e devolve o que `pred` montar com a primeira resposta que reconhecer (null = sem resposta). */
  async _sendAndWait(
    frame: Dict,
    pred: (kind: string, obj: Dict) => Dict | null,
    timeout = REPLY_TIMEOUT_S,
  ): Promise<Dict | null> {
    const w = new _Waiter(pred);
    this._waiters.push(w);
    try {
      await this.conn.sendFrame(frame);
      return await withTimeout(w.fut.promise, timeout);
    } catch (e) {
      if (e instanceof TimeoutError) return null;
      throw e;
    } finally {
      const idx = this._waiters.indexOf(w);
      if (idx !== -1) this._waiters.splice(idx, 1);
    }
  }

  _offer(kind: string, obj: Dict): void {
    for (const w of [...this._waiters]) {
      if (w.fut.done) continue;
      let res: Dict | null = null;
      try {
        res = w.pred(kind, obj);
      } catch {
        res = null;
      }
      if (res !== null) {
        w.fut.resolve(res);
      }
    }
  }

  /** Recusas do jogo: `{"t":"erro","chave"}` ou um evento `aviso` com chave de um dos prefixos. */
  static _refusal(prefixes: readonly string[]): (kind: string, o: Dict) => Dict | null {
    return function check(kind: string, o: Dict): Dict | null {
      if (kind === "frame" && o.t === "erro") {
        const chave = String(o.chave || o.msg || "");
        // Só recusas do assunto: um erro de chat/outra tela no meio não vira "recusado" à toa.
        return prefixes.some((p) => chave.startsWith(p)) ? { ok: false, error: chave } : null;
      }
      if (kind === "ev" && o.k === "aviso") {
        const msg = String(o.msg || "");
        if (prefixes.some((p) => msg.startsWith(p))) {
          return { ok: false, error: msg };
        }
      }
      return null;
    };
  }

  _refusal(prefixes: readonly string[]): (kind: string, o: Dict) => Dict | null {
    return FeaturesManager._refusal(prefixes);
  }

  // ------------------------------------------------------------------ frames
  handleFrame(msg: Dict): void {
    try {
      this._handleFrame(msg);
    } catch (e) {
      // recurso acessório nunca derruba a conexão
      log.exception(`[${this.conn.acc.name}] erro ao tratar frame em features`, e);
    }
  }

  _handleFrame(msg: Dict): void {
    const t = msg.t;
    if (t === "estado") return;
    if (t === "batalha") {
      for (const ev of msg.ev ?? []) {
        if (isDict(ev)) {
          this._onEvent(ev);
          this._offer("ev", ev);
        }
      }
      return;
    }
    if (t === "oferenda" && "protegidos" in msg) {
      const prot = msg.protegidos;
      this.protegidos = Array.isArray(prot) ? prot.map((x: unknown) => _int(x)) : null;
    }
    this._offer("frame", msg);
  }

  _onEvent(e: Dict): void {
    const k = e.k;
    if (k === "autoVendaDepot") {
      this._automation().autoVendaDepot = e.ativo === true;
      this._push("autoVenda", tx(e.ativo === true ? m.autoVendaOn : m.autoVendaOff));
    } else if (k === "marketVendido") {
      const moeda = e.moeda === "orb" ? tx(m.gemas) : "coins";
      const valor = _int(e.valor);
      const desc = String(e.descricao || tx(m.anuncio));
      this._push("marketVendido", tx(m.vendeu, { desc, valor: fmtThousands(valor), moeda }), {
        valor,
        moeda: e.moeda,
      });
      this._notify(tx(m.vendeuAviso, { desc, valor: fmtThousands(valor), moeda }), GREEN);
    } else if (k === "marketExpirou") {
      const desc = String(e.descricao || tx(m.anuncio));
      this._push("marketExpirou", tx(m.expirou, { desc }));
      this._notify(tx(m.expirouAviso, { desc }), GOLD);
    } else if (typeof k === "string" && k.startsWith("marketDevolvido")) {
      this._push("marketDevolvido", tx(m.devolvido, { desc: String(e.descricao || "—") }));
    } else if (k === "marketCriado") {
      this._push("marketCriado", tx(m.criado, { desc: String(e.descricao || "—") }));
    } else if (k === "marketCancelado") {
      this._push("marketCancelado", tx(m.cancelado));
    } else if (k === "marketEstendido") {
      this._push("marketEstendido", tx(m.estendido, { desc: String(e.descricao || "—") }));
    } else if (k === "ovoChocou") {
      const pk = isDict(e.pokemon) ? e.pokemon : {};
      const nome = String(pk.nome || "pokémon");
      const shiny = pk.shiny ? " ✨ shiny" : "";
      this._push("ovoChocou", tx(m.ovo, { nome, shiny }), { shiny: Boolean(pk.shiny) });
      this._notify(tx(m.ovoAviso, { nome, shiny }), pk.shiny ? GOLD : GREEN);
    } else if (k === "bossEntrou") {
      this._push("bossEntrou", tx(m.bossEntrou, { nome: String(e.nome || "boss") }));
    } else if (k === "bossMorto") {
      const nome = String(e.nome || "Boss");
      const drops: Dict[] = (Array.isArray(e.drops) ? e.drops : []).filter((d: unknown): d is Dict => isDict(d));
      const txt =
        drops.map((d) => `${d.nome || "#" + String(d.itemId)}×${_int(d.qtd, 1)}`).join(", ") || tx(m.nada);
      const boss = this.conn.estado.boss;
      if (e.key && isDict(boss)) {
        if (!isDict(boss.vitorias)) boss.vitorias = {};
        boss.vitorias[e.key] = _int(boss.vitorias[e.key]) + 1;
      }
      this._push("bossMorto", tx(m.bossMorto, { nome, txt }), { drops });
      this._notify(tx(m.bossMortoAviso, { nome }), GOLD, [["Drops", txt, false]]);
    } else if (k === "bossPerdeu") {
      this._push("bossPerdeu", tx(m.bossPerdeu, { nome: String(e.nome || tx(m.oBoss)) }));
    } else if (k === "bossAuto") {
      if (!isDict(this.conn.estado.boss)) this.conn.estado.boss = {};
      const boss = this.conn.estado.boss;
      boss.auto = e.ativo === true;
      if (e.key) boss.autoKey = e.key;
      this._push("bossAuto", tx(e.ativo ? m.bossAutoOn : m.bossAutoOff));
    } else if (k === "preyRoletou" || k === "preyEscolheu") {
      this._applyPrey(e);
    } else if (k === "amigoCoinsEnviou") {
      this._push(
        "coins",
        tx(m.coinsEnviou, { valor: fmtThousands(_int(e.valor)), nick: String(e.nick), liquido: fmtThousands(_int(e.liquido)) }),
      );
    } else if (k === "amigoCoinsRecebeu") {
      this._push("coins", tx(m.coinsRecebeu, { valor: fmtThousands(_int(e.valor)), nick: String(e.nick) }));
    } else if (k === "oferenda" || k === "oferendaLote") {
      this._push("oferenda", tx(m.oferenda));
    } else if (k === "sacrificio") {
      this._push("sacrificio", tx(m.sacrificio));
    } else if (k === "sacrificioResgate") {
      this._push("sacrificio", tx(m.sacrificioResgate));
    }
  }

  /** Espelha a cartela devolvida pelo jogo no estado local (o patch de `estado` também chega depois). */
  _applyPrey(e: Dict): void {
    const c = cartelaValida(e.c);
    const i = _int(e.cartela, -1);
    if (c === null || i < 0 || i >= PREY_CARTELAS) return;
    const auto = this._automation();
    const dia = diaDoPrey(this._serverNow());
    let prey: Dict | null = isDict(auto.prey) && auto.prey.dia === dia ? auto.prey : null;
    if (prey === null) {
      prey = { dia, cartelas: Array<Dict | null>(PREY_CARTELAS).fill(null) };
    }
    const cs: Array<Dict | null> = [...(Array.isArray(prey.cartelas) ? prey.cartelas : [])];
    while (cs.length < PREY_CARTELAS) cs.push(null);
    cs[i] = c;
    auto.prey = { ...prey, dia, cartelas: cs };
    if (e.k === "preyEscolheu" && c.pk !== null && c.pk !== undefined) {
      const nome = this._speciesName(c.pk);
      this._push("prey", tx(m.preyEscolheu, { n: i + 1, nome, bonus: preyBonusLabel(c.bonus), est: String(c.est) }));
    } else if (e.k === "preyRoletou") {
      this._push("prey", tx(m.preyRoletou, { n: i + 1, bonus: preyBonusLabel(c.bonus), est: String(c.est) }));
    }
  }

  _speciesName(pid: number): string {
    for (const h of this.conn.hunts) {
      if (isDict(h)) {
        for (const e of h.especies ?? []) {
          if (isDict(e) && _int(e.pokeId) === pid && e.nome) {
            return String(e.nome);
          }
        }
      }
    }
    return String(POKEMON_NAMES[pid] ?? `#${pid}`);
  }

  // ------------------------------------------------------------------ 1) Auto-venda do Depot
  async setAutoVendaDepot(ativo: boolean): Promise<boolean> {
    const val = Boolean(ativo);
    await this.conn.sendFrame({ t: "shop.autoVendaDepot", ativo: val });
    this._automation().autoVendaDepot = val; // o cliente oficial também marca na hora
    log.info(`[${this.conn.acc.name}] shop.autoVendaDepot ativo=${val}`);
    return val;
  }

  // ------------------------------------------------------------------ 3) Banco
  /** Quanto esta conta enviaria (sem enviar nada). */
  bankPlan(target: string, reserve: number): Dict {
    const gold = _int(this.conn.estado.gold);
    const level = _int(this.conn.estado.level);
    const amount = Math.max(0, gold - Math.max(0, pyInt(reserve)));
    const out: Dict = {
      account: `acc${this.conn.acc.index}`,
      id: this.conn.acc.index,
      nick: this.nick,
      gold,
      level,
      amount: 0,
      fee: 0,
      net: 0,
      status: "ok",
      detail: "",
    };
    if (this.nick.toLowerCase() === target.toLowerCase()) {
      return { ...out, status: "skip", detail: tx(m.contaDestino) };
    }
    if (!this.conn.canSend) {
      return { ...out, status: "skip", detail: "offline" };
    }
    if (level < BANK_LEVEL_MIN) {
      return { ...out, status: "skip", detail: tx(m.precisaNivel, { n: BANK_LEVEL_MIN }) };
    }
    if (amount < BANK_MIN) {
      return {
        ...out,
        status: "skip",
        detail: tx(m.abaixoMin, { min: fmtThousands(BANK_MIN) }),
      };
    }
    const fee = bankFee(amount);
    return { ...out, amount, fee, net: amount - fee };
  }

  /** banco.consultar -> confere o destino -> banco.coins. Irreversível: só por pedido do usuário. */
  async bankSend(targetRaw: string, valorRaw: number): Promise<Dict> {
    const target = targetRaw.trim();
    const valor = pyInt(valorRaw);
    if (!NICK_OK.test(target)) {
      throw new FeatureError(tx(m.nickInvalido));
    }
    if (target.toLowerCase() === this.nick.toLowerCase()) {
      throw new FeatureError(tx(m.propriaConta));
    }
    if (valor < BANK_MIN) {
      throw new FeatureError(tx(m.minEnvio, { min: fmtThousands(BANK_MIN) }));
    }
    if (_int(this.conn.estado.level) < BANK_LEVEL_MIN) {
      throw new FeatureError(tx(m.contaNivel, { n: BANK_LEVEL_MIN }));
    }
    const gold = _int(this.conn.estado.gold);
    if (valor > gold) {
      throw new FeatureError(tx(m.saldo));
    }
    return this._bankLock.run(async () => {
      const wait = this._lastBankAt > 0 ? this.bankCooldownS - (monotonic() - this._lastBankAt) : 0;
      if (wait > 0) await sleep(wait);
      const refusal = this._refusal(["amigos.", "banco.", "chat."]);

      const destino = (kind: string, o: Dict): Dict | null => {
        if (kind === "ev" && o.k === "bancoDestino" && String(o.pedido || "").toLowerCase() === target.toLowerCase()) {
          return { ok: !o.erro, error: o.erro, nick: o.nick, level: o.level };
        }
        return refusal(kind, o);
      };

      const d = await this._sendAndWait({ t: "banco.consultar", nick: target }, destino);
      if (d === null) {
        return { ok: false, status: "timeout", detail: tx(m.destinoTimeout) };
      }
      if (!d.ok) {
        return { ok: false, status: "recusado", detail: String(d.error || tx(m.destinoRecusado)) };
      }
      const real = String(d.nick || target);
      if (real.toLowerCase() !== target.toLowerCase()) {
        return { ok: false, status: "recusado", detail: tx(m.outroNick, { nick: real }) };
      }
      if (d.level !== null && d.level !== undefined && _int(d.level) < BANK_LEVEL_MIN) {
        return { ok: false, status: "recusado", detail: tx(m.semNivel, { nick: real, n: BANK_LEVEL_MIN }) };
      }

      const enviado = (kind: string, o: Dict): Dict | null => {
        if (kind === "ev" && o.k === "amigoCoinsEnviou" && String(o.nick || "").toLowerCase() === real.toLowerCase()) {
          return { ok: true, liquido: o.liquido };
        }
        return refusal(kind, o);
      };

      this._lastBankAt = monotonic();
      let r = await this._sendAndWait({ t: "banco.coins", nick: real, valor }, enviado);
      log.info(`[${this.conn.acc.name}] banco.coins ${valor} -> ${real} (${JSON.stringify(r)})`);
      const fee = bankFee(valor);
      if (r === null) {
        // Sem o evento: confere pelo saldo (o patch de estado chega com o gold novo).
        if (_int(this.conn.estado.gold) <= gold - valor) {
          r = { ok: true };
        } else {
          return {
            ok: false,
            status: "incerto",
            amount: valor,
            detail: tx(m.incerto),
          };
        }
      }
      if (!r.ok) {
        return { ok: false, status: "recusado", detail: String(r.error || tx(m.recusado)) };
      }
      this._push("coins", tx(m.enviouPara, { valor: fmtThousands(valor), nick: real }));
      return {
        ok: true,
        status: "enviado",
        amount: valor,
        fee,
        net: _int(r.liquido, valor - fee) || valor - fee,
        to: real,
      };
    });
  }

  // ------------------------------------------------------------------ 4) Mercado
  marketCfg(): Dict {
    const m = this.conn.mercadoCfg ?? {};
    return {
      precoMinGold: _int(m.precoMinGold, PRICE_MIN_DEFAULT) || PRICE_MIN_DEFAULT,
      precoMinOrb: _int(m.precoMinOrb, PRICE_MIN_DEFAULT) || PRICE_MIN_DEFAULT,
      taxaDiaria: _int(m.taxaDiaria, MARKET_DAILY_FEE_DEFAULT),
      diasMin: _int(m.diasMin, MARKET_DAYS_MIN_DEFAULT) || MARKET_DAYS_MIN_DEFAULT,
      diasMax: _int(m.diasMax, MARKET_DAYS_MAX_DEFAULT) || MARKET_DAYS_MAX_DEFAULT,
      taxaGoldPct: pyRound(pyFloat(m.taxaGoldPct || MARKET_FEE_GOLD * 100), 2),
    };
  }

  _checkPrice(preco: number, moeda: string): void {
    if (moeda !== "gold" && moeda !== "orb") {
      throw new FeatureError(tx(m.moedaInvalida));
    }
    const cfg = this.marketCfg();
    const minimo = moeda === "orb" ? cfg.precoMinOrb : cfg.precoMinGold;
    if (preco < minimo) {
      throw new FeatureError(tx(m.precoMin, { min: minimo }));
    }
  }

  async marketCreate(opts: MarketCreateOptions): Promise<Dict> {
    const { tipo, itemId = null, pokemonId = null, qtd, preco, moeda, dias = null } = opts;
    this._checkPrice(preco, moeda);
    const est = this.conn.estado;
    const frame: Dict = {
      t: "market.criar",
      tipo,
      itemId: null,
      pokemonId: null,
      casaId: null,
      bicicletaId: null,
      qtd: pyInt(qtd),
      preco: pyInt(preco),
      moeda,
      dias: null,
    };
    if (tipo === "item") {
      if (!itemId) {
        throw new FeatureError(tx(m.escolhaItem));
      }
      const tem = _int((est.items ?? {})[String(itemId)]);
      const presos = _int((est.automation?.itensPresos ?? {})[String(itemId)]);
      const livres = Math.max(0, tem - Math.min(tem, presos));
      if (qtd < 1 || qtd > livres) {
        throw new FeatureError(tx(m.qtdInvalida, { n: livres }));
      }
      frame.itemId = pyInt(itemId);
    } else if (tipo === "pokemon") {
      const pk = (est.pokemons ?? []).find((p: unknown) => isDict(p) && _int(p.id) === pokemonId) ?? null;
      if (pk === null) {
        throw new FeatureError(tx(m.pkNaoEncontrado));
      }
      if (pokemonId === _int(est.activeId, -1) || (pk.slot !== null && pk.slot !== undefined)) {
        throw new FeatureError(tx(m.tireEquipe));
      }
      if (pk.starter) {
        throw new FeatureError(tx(m.inicialNao));
      }
      const travados = new Set<number>((est.automation?.pokemonTravado ?? []).map((x: unknown) => _int(x)));
      if (pokemonId !== null && travados.has(pokemonId)) {
        throw new FeatureError(tx(m.colecao));
      }
      if (pk.heldItemId === XP_SHARE_HELD_ID) {
        throw new FeatureError(tx(m.expShare));
      }
      const cfg = this.marketCfg();
      if (dias === null || dias === undefined || pyInt(dias) < cfg.diasMin || pyInt(dias) > cfg.diasMax) {
        throw new FeatureError(tx(m.dias, { min: cfg.diasMin, max: cfg.diasMax }));
      }
      const custo = cfg.taxaDiaria * pyInt(dias);
      if (custo > _int(est.gold)) {
        throw new FeatureError(tx(m.estadia, { custo: fmtThousands(custo) }));
      }
      frame.pokemonId = pyInt(pokemonId);
      frame.qtd = 1;
      frame.dias = pyInt(dias);
    } else {
      throw new FeatureError(tx(m.tipoInvalido));
    }
    const refusal = this._refusal(["market.", "cm."]);
    const criado = (kind: string, o: Dict): Dict | null => {
      if (kind === "ev" && o.k === "marketCriado") {
        return { ok: true, descricao: o.descricao };
      }
      if (kind === "ev" && o.k === "marketLimitePokemon") {
        return { ok: false, error: tx(m.limitePk) };
      }
      return refusal(kind, o);
    };

    const r = await this._sendAndWait(frame, criado);
    log.info(
      `[${this.conn.acc.name}] market.criar ${JSON.stringify({
        tipo: frame.tipo,
        itemId: frame.itemId,
        pokemonId: frame.pokemonId,
        qtd: frame.qtd,
        preco: frame.preco,
        moeda: frame.moeda,
        dias: frame.dias,
      })} -> ${JSON.stringify(r)}`,
    );
    if (r === null) {
      return { ok: true, confirmed: false };
    }
    return { ...r, confirmed: Boolean(r.ok) };
  }

  async marketCancel(listingId: number): Promise<Dict> {
    const refusal = this._refusal(["market.", "cm."]);
    const r = await this._sendAndWait({ t: "market.cancelar", id: pyInt(listingId) }, (k, o) =>
      k === "ev" && o.k === "marketCancelado" ? { ok: true } : refusal(k, o),
    );
    return r === null ? { ok: true, confirmed: false } : { ...r, confirmed: Boolean(r.ok) };
  }

  async marketEdit(listingId: number, opts: MarketEditOptions): Promise<Dict> {
    const { preco = null, moeda = null, dias = null } = opts;
    const out: Dict = { ok: true };
    const refusal = this._refusal(["market.", "cm."]);
    if (dias) {
      const cfg = this.marketCfg();
      if (pyInt(dias) < 1 || pyInt(dias) > cfg.diasMax) {
        throw new FeatureError(tx(m.dias, { min: 1, max: cfg.diasMax }));
      }
      const r = await this._sendAndWait({ t: "market.estender", id: pyInt(listingId), dias: pyInt(dias) }, (k, o) =>
        k === "ev" && o.k === "marketEstendido" ? { ok: true, expiraEm: o.expiraEm } : refusal(k, o),
      );
      out.extended = r === null ? { ok: true, confirmed: false } : { ...r, confirmed: Boolean(r.ok) };
      if (r !== null && !r.ok) {
        return { ...out, ok: false, error: r.error };
      }
    }
    if (preco !== null && preco !== undefined) {
      const m = moeda || "gold";
      this._checkPrice(pyInt(preco), m);
      // O jogo não manda evento próprio para a edição: só a recusa (aviso/erro) volta.
      const r = await this._sendAndWait(
        { t: "market.editar", id: pyInt(listingId), preco: pyInt(preco), moeda: m },
        refusal,
        2.0,
      );
      out.edited = r === null ? { ok: true, confirmed: false } : { ...r, confirmed: false };
      if (r !== null && !r.ok) {
        return { ...out, ok: false, error: r.error };
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ 5) Prey
  preyView(): Dict {
    const auto = this.conn.estado.automation ?? {};
    const dia = diaDoPrey(this._serverNow());
    const prey = preyDoMomento(auto, dia);
    const cartelas: Array<Dict | null> = [];
    for (const c of prey.cartelas as Array<Dict | null>) {
      if (c === null) {
        cartelas.push(null);
        continue;
      }
      const vals = PREY_VALOR[c.bonus || ""] ?? [0, 0, 0, 0, 0];
      cartelas.push({
        ...c,
        pkNome: c.pk ? this._speciesName(c.pk) : null,
        valor: c.bonus ? (vals[(c.est || 1) - 1] ?? 0) : null,
        opcoes: (c.lista ?? []).map((i: number) => ({ pokeId: i, nome: this._speciesName(i) })),
      });
    }
    return {
      dia,
      liberadas: cartelasLiberadas(auto),
      cartelas,
      auto: Boolean(this.conn.acc.autoPrey),
    };
  }

  /** Só a roletada GRÁTIS do dia (categoria 'tudo', n=0). As pagas não são expostas. */
  async preyRollFree(cartela: number): Promise<Dict> {
    const auto = this.conn.estado.automation ?? {};
    const dia = diaDoPrey(this._serverNow());
    if (cartela < 0 || cartela >= cartelasLiberadas(auto)) {
      throw new FeatureError(tx(m.cartelaBloq));
    }
    const c = preyDoMomento(auto, dia).cartelas[cartela];
    if (c && (c.bonus || c.lista)) {
      throw new FeatureError(tx(m.roletadaUsada));
    }
    const refusal = this._refusal(["prey."]);
    const r = await this._sendAndWait(
      { t: "prey.roletar", cartela, categoria: "tudo", dia, n: 0 },
      (k, o) =>
        k === "ev" && o.k === "preyRoletou" && _int(o.cartela, -1) === cartela
          ? { ok: true, c: cartelaValida(o.c) }
          : refusal(k, o),
      12.0,
    );
    return r === null ? { ok: true, confirmed: false } : { ...r, confirmed: Boolean(r.ok) };
  }

  async preyChoose(cartela: number, pk: number): Promise<Dict> {
    const auto = this.conn.estado.automation ?? {};
    const dia = diaDoPrey(this._serverNow());
    if (cartela < 0 || cartela >= cartelasLiberadas(auto)) {
      throw new FeatureError(tx(m.cartelaBloq));
    }
    const c = preyDoMomento(auto, dia).cartelas[cartela];
    if (!c || !c.lista) {
      throw new FeatureError(tx(m.roleteAntes));
    }
    if (c.pk !== null && c.pk !== undefined) {
      throw new FeatureError(tx(m.jaEscolhido));
    }
    if (!c.lista.includes(pk)) {
      throw new FeatureError(tx(m.foraLista));
    }
    const refusal = this._refusal(["prey."]);
    const r = await this._sendAndWait(
      { t: "prey.escolher", cartela, dia, pk: pyInt(pk) },
      (k, o) =>
        k === "ev" && o.k === "preyEscolheu" && _int(o.cartela, -1) === cartela
          ? { ok: true, c: cartelaValida(o.c) }
          : refusal(k, o),
      12.0,
    );
    return r === null ? { ok: true, confirmed: false } : { ...r, confirmed: Boolean(r.ok) };
  }

  /** Espécie para a cartela: primeiro a da hunt atual; depois a da hunt mais alta liberada pelo nível. */
  pickPreySpecies(lista: number[]): number | null {
    if (!lista || lista.length === 0) return null;
    const hunts = this.conn.hunts.filter((h) => isDict(h));
    const sess = this.conn.hunt.session;
    const slug = (sess ? sess.slug : null) || this.conn.estado.huntSlug;
    const cur = hunts.find((h) => h.slug === slug) ?? null;
    if (cur) {
      for (const e of cur.especies ?? []) {
        if (isDict(e) && lista.includes(_int(e.pokeId))) {
          return _int(e.pokeId);
        }
      }
    }
    const level = _int(this.conn.estado.level);
    let best: [number, number] | null = null;
    for (const h of hunts) {
      const nivel = _int(h.nivel);
      if (nivel > level || h.area === "outland") continue;
      for (const e of h.especies ?? []) {
        const pid = isDict(e) ? _int(e.pokeId) : 0;
        if (lista.includes(pid) && (best === null || nivel > best[0])) {
          best = [nivel, pid];
        }
      }
    }
    return best ? best[1] : null;
  }

  _preyMayTry(key: string): boolean {
    const [n, last] = this._preyTries.get(key) ?? [0, 0.0];
    if (n >= PREY_MAX_TRIES || (last > 0 && monotonic() - last < PREY_RETRY_S)) {
      return false;
    }
    this._preyTries.set(key, [n + 1, monotonic()]);
    return true;
  }

  /**
   * Prey diário (opt-in): faz a roletada grátis de cada cartela liberada e escolhe a espécie da hunt.
   * Nunca usa roletada paga. Uma ação por chamada.
   */
  async checkAutoPrey(): Promise<void> {
    if (!this.conn.acc.autoPrey || !this.conn.canSend || this.isAutomationPaused()) return;
    const tNow = monotonic();
    if (this._lastPreyTick > 0 && tNow - this._lastPreyTick < PREY_TICK_S) return;
    this._lastPreyTick = tNow;
    const auto = this.conn.estado.automation;
    if (!isDict(auto)) return;
    const dia = diaDoPrey(this._serverNow());
    const prey = preyDoMomento(auto, dia);
    const total = cartelasLiberadas(auto);
    for (let i = 0; i < total; i++) {
      const c = prey.cartelas[i];
      if (c === null || (!c.lista && !c.bonus)) {
        if (this._preyMayTry(`${dia}:${i}:roletar`)) {
          await this.conn.sendFrame({ t: "prey.roletar", cartela: i, categoria: "tudo", dia, n: 0 });
          log.info(`[${this.conn.acc.name}] Auto-Prey: roletada grátis da cartela ${i + 1} (${dia})`);
        }
        return;
      }
      if (c.lista && (c.pk === null || c.pk === undefined)) {
        const pk = this.pickPreySpecies(c.lista);
        if (pk === null) {
          const wKey = `${dia}:${i}`;
          if (!this._preyWarned.has(wKey)) {
            this._preyWarned.add(wKey);
            this._push(
              "prey",
              tx(m.preyManual, { n: i + 1 }),
            );
          }
          continue;
        }
        if (this._preyMayTry(`${dia}:${i}:escolher:${pk}`)) {
          await this.conn.sendFrame({ t: "prey.escolher", cartela: i, dia, pk });
          log.info(`[${this.conn.acc.name}] Auto-Prey: cartela ${i + 1} -> espécie ${pk}`);
          this._notify(
            tx(m.preyAviso, { n: i + 1, nome: this._speciesName(pk), bonus: preyBonusLabel(c.bonus), est: String(c.est) }),
            BLUE,
          );
        }
        return;
      }
    }
  }

  // ------------------------------------------------------------------ 6) Boss
  bosses(): Dict[] {
    const items = this.conn.estado.items ?? {};
    const level = _int(this.conn.estado.level);
    const out: Dict[] = [];
    for (const b of this.conn.bossesJogaveis ?? []) {
      if (!isDict(b) || !b.key) continue;
      const ent = isDict(b.entrada) ? b.entrada : {};
      const nvMin = _int(b.minNivelTreinador || b.level);
      const tem = _int(items[String(ent.itemId)]);
      const qty = _int(ent.qtd, 1);
      out.push({
        key: b.key,
        name: b.name || b.key,
        level: _int(b.level),
        minLevel: nvMin,
        levelOk: level >= nvMin,
        entry: { itemId: ent.itemId ?? null, qty, name: ent.nome ?? null },
        have: tem,
        entries: floorDiv(tem, Math.max(1, qty)),
      });
    }
    return out;
  }

  _bossKeyOk(key: string): boolean {
    const keys = new Set(this.bosses().map((b) => b.key));
    return keys.size === 0 || keys.has(key);
  }

  async bossAuto(ativo: boolean, key: string): Promise<Dict> {
    if (ativo && !this._bossKeyOk(key)) {
      throw new FeatureError(tx(m.bossDesconhecido));
    }
    const val = Boolean(ativo);
    await this.conn.sendFrame({ t: "boss.auto", ativo: val, key });
    if (!isDict(this.conn.estado.boss)) this.conn.estado.boss = {};
    const boss = this.conn.estado.boss;
    boss.auto = val;
    if (val) boss.autoKey = key;
    return { ok: true, auto: val, key };
  }

  async bossEnter(key: string): Promise<Dict> {
    const b = this.bosses().find((x) => x.key === key) ?? null;
    if (b === null) {
      throw new FeatureError(tx(m.bossDesconhecido));
    }
    if (!b.levelOk) {
      throw new FeatureError(tx(m.nivelTreinador, { n: b.minLevel }));
    }
    if (b.have < b.entry.qty) {
      throw new FeatureError(tx(m.faltamItens));
    }
    await this.conn.sendFrame({ t: "boss.entrar", key });
    return { ok: true };
  }

  async bossLeave(): Promise<Dict> {
    await this.conn.sendFrame({ t: "boss.sair" });
    return { ok: true };
  }

  // ------------------------------------------------------------------ 7) Oferenda / Sacrifício
  async fetchProtegidos(): Promise<number[] | null> {
    const r = await this._sendAndWait({ t: "oferenda.protegidos" }, (k, o) =>
      k === "frame" && o.t === "oferenda" && "protegidos" in o ? { ids: o.protegidos } : null,
    );
    if (r === null || !Array.isArray(r.ids)) return null;
    this.protegidos = r.ids.map((x: unknown) => _int(x));
    return this.protegidos;
  }

  /** Separa os ids pedidos em liberados e bloqueados (com o motivo). */
  screenDestroy(ids: number[], protegidos: ReadonlySet<number>): [number[], Dict[]] {
    const est = this.conn.estado;
    const byId = new Map<number, Dict>();
    for (const p of est.pokemons ?? []) {
      if (isDict(p)) byId.set(_int(p.id), p);
    }
    const ok: number[] = [];
    const blocked: Dict[] = [];
    const seen = new Set<number>();
    for (const raw of ids) {
      const pid = pyInt(raw);
      if (seen.has(pid)) continue;
      seen.add(pid);
      const pk = byId.get(pid) ?? null;
      const why = pk === null ? tx(m.naoEncontrado) : destroyBlockReason(pk, est, protegidos);
      if (why) {
        blocked.push({ id: pid, nome: pk?.nome ?? null, reason: why });
      } else {
        ok.push(pid);
      }
    }
    if (ok.length > 0 && ok.length >= byId.size) {
      // Nunca deixa a conta sem nenhum pokémon.
      const last = ok.pop()!;
      blocked.push({ id: last, nome: byId.get(last)?.nome ?? null, reason: tx(m.semPokemon) });
    }
    return [ok, blocked];
  }

  async destroy(kind: string, ids: number[]): Promise<Dict> {
    const limit = kind === "oferenda" ? OFERENDA_CASAS : SACRIFICIO_LOTE_MAX;
    if (!ids || ids.length === 0) {
      throw new FeatureError(tx(m.escolhaUm));
    }
    if (ids.length > limit) {
      throw new FeatureError(tx(m.maxPorVez, { n: limit }));
    }
    const prot = await this.fetchProtegidos();
    if (prot === null) {
      throw new FeatureError(tx(m.semProtegidos));
    }
    const [ok, blocked] = this.screenDestroy(ids, new Set(prot));
    if (blocked.length > 0) {
      return {
        ok: false,
        sent: [],
        blocked,
        error: tx(m.naoDestruir),
      };
    }
    const frame: Dict =
      kind === "oferenda"
        ? { t: "oferenda.girar", pokemonIds: ok }
        : { t: "sacrificio.sacrificar", pokemonIds: ok };
    const kOk = kind === "oferenda" ? "oferenda" : "sacrificio";
    const refusal = this._refusal(["oferenda.", "sacrificio."]);
    const r = await this._sendAndWait(
      frame,
      (k, o) => {
        if (k === "ev" && o.k === kOk) {
          const evCopy: Dict = {};
          for (const [kk, v] of Object.entries(o)) {
            if (kk !== "k") evCopy[kk] = v;
          }
          return { ok: true, ev: evCopy };
        }
        return refusal(k, o);
      },
      12.0,
    );
    log.warn(`[${this.conn.acc.name}] ${frame.t} enviado: ${JSON.stringify(ok)} -> ${JSON.stringify(r)}`);
    if (r === null) {
      return { ok: true, confirmed: false, sent: ok, blocked: [] };
    }
    return { ...r, confirmed: Boolean(r.ok), sent: r.ok ? ok : [], blocked: [] };
  }

  async sacrificioResgatar(): Promise<Dict> {
    const refusal = this._refusal(["sacrificio."]);
    const r = await this._sendAndWait({ t: "sacrificio.resgatar" }, (k, o) =>
      k === "ev" && o.k === "sacrificioResgate" ? { ok: true } : refusal(k, o),
    );
    return r === null ? { ok: true, confirmed: false } : { ...r, confirmed: Boolean(r.ok) };
  }

  // ------------------------------------------------------------------ painel
  view(): Dict {
    const est = this.conn.estado;
    const auto = est.automation ?? {};
    const boss = isDict(est.boss) ? est.boss : {};
    return {
      account: `acc${this.conn.acc.index}`,
      online: Boolean(this.conn.canSend),
      gold: _int(est.gold),
      level: _int(est.level),
      autoVendaDepot: auto.autoVendaDepot === true,
      autoPrey: Boolean(this.conn.acc.autoPrey),
      prey: this.preyView(),
      boss: { auto: Boolean(boss.auto), autoKey: boss.autoKey ?? null, bosses: this.bosses() },
      bank: {
        min: BANK_MIN,
        feePct: Math.trunc(BANK_FEE * 100),
        levelMin: BANK_LEVEL_MIN,
        cooldownS: BANK_COOLDOWN_S,
      },
      market: this.marketCfg(),
      events: [...this.feed],
    };
  }
}
