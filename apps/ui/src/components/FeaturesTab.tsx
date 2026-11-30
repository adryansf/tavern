import { Check, Coins, Crown, Flame, Gift, Loader2, RefreshCw, ShoppingBag, Store, Target } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog } from "@/components/ui";
import { numId } from "@/lib/actions";
import {
  bankFee,
  featuresApi,
  PREY_BONUS_LABEL,
  preyValueText,
  type ConsolidateRow,
  type ConsolidateTotal,
  type DestroyCandidate,
  type FeaturesView,
  type NewListing,
} from "@/lib/features";
import { marketApi, type Listing } from "@/lib/market";
import { useAccount, useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { fmtDec, fmtInt, fmtShort } from "@/lib/utils";
import { msgs, useLocale, useT } from "@/lib/i18n";

const m = msgs({
  recusou: { pt: "O jogo recusou.", en: "The game refused.", es: "El juego lo rechazó." },
  naoConfirmou: {
    pt: "{ok} (enviado; o jogo ainda não confirmou)",
    en: "{ok} (sent; the game hasn't confirmed yet)",
    es: "{ok} (enviado; el juego aún no lo confirmó)",
  },
  carregando: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  offline: {
    pt: "A conta está offline: as ações ficam desativadas até ela voltar.",
    en: "The account is offline: actions are disabled until it comes back.",
    es: "La cuenta está offline: las acciones quedan desactivadas hasta que vuelva.",
  },
  automacaoExtra: { pt: "Automação extra", en: "Extra automation", es: "Automatización extra" },
  autoVendaLabel: { pt: "Auto-venda do Depot (jogo)", en: "Depot auto-sell (game)", es: "Autoventa del Depot (juego)" },
  autoVendaDesc: {
    pt: "Vende ao NPC, na hora da captura, todo Pokémon que iria para o Depot. Nunca vende shiny, lendário, mega, P5, refinado, com TM, o inicial nem a equipe; o que o Auto-Coleção guarda fica.",
    en: "Sells to the NPC, right when it's caught, every Pokémon that would go to the Depot. Never sells shiny, legendary, mega, P5, refined, with TM, the starter or the team; whatever Auto-Collection keeps stays.",
    es: "Vende al NPC, en el momento de la captura, todo Pokémon que iría al Depot. Nunca vende shiny, legendario, mega, P5, refinado, con TM, el inicial ni el equipo; lo que guarda la Auto-Colección se queda.",
  },
  autoVendaOff: { pt: "Auto-venda desligada.", en: "Auto-sell turned off.", es: "Autoventa desactivada." },
  autoVendaOn: { pt: "Auto-venda ligada.", en: "Auto-sell turned on.", es: "Autoventa activada." },
  autoVendaAsk: { pt: "Ligar a Auto-venda do Depot?", en: "Turn on Depot auto-sell?", es: "¿Activar la autoventa del Depot?" },
  ligar: { pt: "Ligar", en: "Turn on", es: "Activar" },
  autoVendaMsg: {
    pt: () => (
      <>
        Todo Pokémon capturado (hunt e Safari) que iria para o Depot é <b>vendido ao NPC na hora</b>. Ajuste o Auto-Coleção antes:{" "}
        <b>o vendido não volta</b>. O que já está no Depot fica onde está.
      </>
    ),
    en: () => (
      <>
        Every Pokémon caught (hunt and Safari) that would go to the Depot is <b>sold to the NPC right away</b>. Adjust Auto-Collection first:{" "}
        <b>sold Pokémon don't come back</b>. What's already in the Depot stays where it is.
      </>
    ),
    es: () => (
      <>
        Todo Pokémon capturado (hunt y Safari) que iría al Depot se <b>vende al NPC en el acto</b>. Ajusta la Auto-Colección antes:{" "}
        <b>lo vendido no vuelve</b>. Lo que ya está en el Depot se queda donde está.
      </>
    ),
  },
  preyAutoLabel: { pt: "Prey diário automático", en: "Automatic daily Prey", es: "Prey diario automático" },
  preyAutoDesc: {
    pt: "Faz só a roletada GRÁTIS de cada cartela e escolhe a espécie da hunt atual (ou da hunt mais alta liberada). Nunca usa roletada paga.",
    en: "Only does the FREE roll of each card and picks the species from the current hunt (or the highest unlocked hunt). Never uses a paid roll.",
    es: "Solo hace la tirada GRATIS de cada cartilla y elige la especie de la hunt actual (o de la hunt más alta desbloqueada). Nunca usa tiradas pagas.",
  },
  preyDia: { pt: "Prey · até {dia}", en: "Prey · until {dia}", es: "Prey · hasta {dia}" },
  cartela: { pt: "Cartela {n}", en: "Card {n}", es: "Cartilla {n}" },
  bloqueada: {
    pt: "Bloqueada (desbloqueia no jogo com Gemas).",
    en: "Locked (unlock it in the game with Gems).",
    es: "Bloqueada (se desbloquea en el juego con Gemas).",
  },
  roletadaFeita: { pt: "Roletada grátis feita.", en: "Free roll done.", es: "Tirada gratis hecha." },
  roletar: { pt: "Roletar grátis", en: "Free roll", es: "Tirar gratis" },
  ativaEm: {
    pt: (v: { nome: string }) => <>Ativa em <b className="text-fg">{v.nome}</b>.</>,
    en: (v: { nome: string }) => <>Active on <b className="text-fg">{v.nome}</b>.</>,
    es: (v: { nome: string }) => <>Activa en <b className="text-fg">{v.nome}</b>.</>,
  },
  escolhaEspecie: {
    pt: "Escolha a espécie (fica até a virada das 18:00):",
    en: "Pick the species (it stays until the 18:00 reset):",
    es: "Elige la especie (se mantiene hasta el cambio de las 18:00):",
  },
  escolherQ: { pt: "Escolher {nome}?", en: "Pick {nome}?", es: "¿Elegir {nome}?" },
  escolher: { pt: "Escolher", en: "Pick", es: "Elegir" },
  escolhaMsg: {
    pt: "A escolha não se troca até a virada do dia (ou uma roletada paga no jogo).",
    en: "The choice can't be changed until the daily reset (or a paid roll in the game).",
    es: "La elección no se cambia hasta el cambio de día (o una tirada paga en el juego).",
  },
  cartelaOk: { pt: "Cartela {n}: {nome}.", en: "Card {n}: {nome}.", es: "Cartilla {n}: {nome}." },
  eventos: { pt: "Eventos recentes", en: "Recent events", es: "Eventos recientes" },
  atualizarEventos: { pt: "Atualizar eventos", en: "Refresh events", es: "Actualizar eventos" },
  semEventos: {
    pt: "Nada por enquanto (vendas, ovos, boss, prey e Gold aparecem aqui).",
    en: "Nothing yet (sales, eggs, boss, prey and Gold show up here).",
    es: "Nada por ahora (ventas, huevos, boss, prey y Oro aparecen aquí).",
  },
  semBoss: {
    pt: "O jogo não informou arenas de boss para esta conta (reconecte para atualizar).",
    en: "The game didn't report any boss arenas for this account (reconnect to refresh).",
    es: "El juego no informó arenas de boss para esta cuenta (reconecta para actualizar).",
  },
  escolherBoss: { pt: "Escolher boss", en: "Select boss", es: "Elegir boss" },
  bossOpt: {
    pt: "{nome} · Nv {lv}+ · {n} entrada(s)",
    en: "{nome} · Lv {lv}+ · {n} entry(ies)",
    es: "{nome} · Nv {lv}+ · {n} entrada(s)",
  },
  entrando: { pt: "Entrando na arena.", en: "Entering the arena.", es: "Entrando a la arena." },
  entrar: { pt: "Entrar", en: "Enter", es: "Entrar" },
  saindo: { pt: "Saindo da arena.", en: "Leaving the arena.", es: "Saliendo de la arena." },
  sair: { pt: "Sair", en: "Leave", es: "Salir" },
  sairBossQ: { pt: "Sair da arena de boss?", en: "Leave the boss arena?", es: "¿Salir de la arena de boss?" },
  sairBossMsg: {
    pt: "A conta sai da luta atual de boss e volta para a hunt ou para o Centro Pokémon.",
    en: "The account leaves the current boss fight and returns to the hunt or Pokémon Center.",
    es: "La cuenta sale de la pelea actual de boss y vuelve a la hunt o al Centro Pokémon.",
  },
  entrada: {
    pt: "Entrada: {qty}× {item} (tem {have})",
    en: "Entry: {qty}× {item} (you have {have})",
    es: "Entrada: {qty}× {item} (tienes {have})",
  },
  itemN: { pt: "item #{id}", en: "item #{id}", es: "ítem #{id}" },
  precisaNivel: { pt: " · precisa de nível {lv}", en: " · needs level {lv}", es: " · requiere nivel {lv}" },
  bossAutoLabel: { pt: "Repetir boss automaticamente (jogo)", en: "Repeat boss automatically (game)", es: "Repetir boss automáticamente (juego)" },
  bossOutro: { pt: "Ligado em outro boss ({nome}).", en: "On for another boss ({nome}).", es: "Activado en otro boss ({nome})." },
  bossAutoDesc: {
    pt: "Ao fim de cada luta, cura no Centro e volta enquanto houver entradas.",
    en: "After each fight, heals at the Center and goes back while there are entries left.",
    es: "Al final de cada pelea, cura en el Centro y vuelve mientras haya entradas.",
  },
  publicarQ: { pt: "Publicar anúncio?", en: "Post listing?", es: "¿Publicar anuncio?" },
  publicar: { pt: "Publicar", en: "Post", es: "Publicar" },
  pokemonN: { pt: "Pokémon #{id}", en: "Pokémon #{id}", es: "Pokémon #{id}" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  moedaLabel: { pt: "Moeda", en: "Currency", es: "Moneda" },
  precoItem: { pt: "Preço de {nome}", en: "Price for {nome}", es: "Precio de {nome}" },
  publicarMsg: {
    pt: (v: { what: string; preco: string; moeda: string; cada: boolean }) => <>{v.what} por <b>{v.preco}</b> {v.moeda}{v.cada ? " cada" : ""}.</>,
    en: (v: { what: string; preco: string; moeda: string; cada: boolean }) => <>{v.what} for <b>{v.preco}</b> {v.moeda}{v.cada ? " each" : ""}.</>,
    es: (v: { what: string; preco: string; moeda: string; cada: boolean }) => <>{v.what} por <b>{v.preco}</b> {v.moeda}{v.cada ? " cada uno" : ""}.</>,
  },
  voceRecebe: {
    pt: (v: { net: string }) => <> Você recebe ≈ <b>{v.net}</b> Gold após a taxa.</>,
    en: (v: { net: string }) => <> You get ≈ <b>{v.net}</b> Gold after the fee.</>,
    es: (v: { net: string }) => <> Recibes ≈ <b>{v.net}</b> Oro después de la tasa.</>,
  },
  estadia: {
    pt: (v: { dias: number; stay: string }) => <> A estadia de {v.dias} dia(s) custa <b>{v.stay}</b> Gold agora (experimental).</>,
    en: (v: { dias: number; stay: string }) => <> The {v.dias}-day stay costs <b>{v.stay}</b> Gold now (experimental).</>,
    es: (v: { dias: number; stay: string }) => <> La estadía de {v.dias} día(s) cuesta <b>{v.stay}</b> Oro ahora (experimental).</>,
  },
  publicado: { pt: "Anúncio publicado.", en: "Listing posted.", es: "Anuncio publicado." },
  venderMercado: { pt: "Vender no mercado", en: "Sell on the market", es: "Vender en el mercado" },
  tipo: { pt: "Tipo", en: "Type", es: "Tipo" },
  item: { pt: "Item", en: "Item", es: "Ítem" },
  pokemonExp: { pt: "Pokémon (experimental)", en: "Pokémon (experimental)", es: "Pokémon (experimental)" },
  escolha: { pt: "Escolha…", en: "Choose…", es: "Elige…" },
  idPokemon: {
    pt: "ID do Pokémon (fora da equipe e da Coleção)",
    en: "Pokémon ID (not in the team or Collection)",
    es: "ID del Pokémon (fuera del equipo y de la Colección)",
  },
  quantidade: { pt: "Quantidade", en: "Quantity", es: "Cantidad" },
  dias: { pt: "Dias ({min}–{max}) · {taxa}/dia", en: "Days ({min}–{max}) · {taxa}/day", es: "Días ({min}–{max}) · {taxa}/día" },
  preco: { pt: "Preço {un} (mín. {min})", en: "Price {un} (min. {min})", es: "Precio {un} (mín. {min})" },
  porUnidade: { pt: "por unidade", en: "per unit", es: "por unidad" },
  recebe: {
    pt: "Recebe ≈ {net} Gold (taxa {pct}%).",
    en: "You get ≈ {net} Gold ({pct}% fee).",
    es: "Recibes ≈ {net} Oro (tasa {pct}%).",
  },
  gemasTaxa: {
    pt: "Gemas: taxa por faixa, calculada pelo jogo.",
    en: "Gems: tiered fee, calculated by the game.",
    es: "Gemas: tasa por tramo, calculada por el juego.",
  },
  anunciar: { pt: "Anunciar", en: "List", es: "Anunciar" },
  meusAnuncios: { pt: "Meus anúncios", en: "My listings", es: "Mis anuncios" },
  atualizar: { pt: "Atualizar", en: "Refresh", es: "Actualizar" },
  nenhumAnuncio: { pt: "Nenhum anúncio ativo.", en: "No active listings.", es: "Ningún anuncio activo." },
  nv: { pt: " Nv {lv}", en: " Lv {lv}", es: " Nv {lv}" },
  qtdItem: { pt: "{qtd}× item #{id}", en: "{qtd}× item #{id}", es: "{qtd}× ítem #{id}" },
  diasEstender: { pt: "Dias a estender", en: "Days to extend", es: "Días a extender" },
  salvarQ: { pt: "Salvar anúncio?", en: "Save listing?", es: "¿Guardar anuncio?" },
  salvar: { pt: "Salvar", en: "Save", es: "Guardar" },
  novoPreco: {
    pt: (v: { preco: string }) => <>Novo preço: <b>{v.preco}</b>. </>,
    en: (v: { preco: string }) => <>New price: <b>{v.preco}</b>. </>,
    es: (v: { preco: string }) => <>Nuevo precio: <b>{v.preco}</b>. </>,
  },
  estender: {
    pt: "Estender {dias} dia(s) (cobra a estadia em Gold).",
    en: "Extend {dias} day(s) (charges the stay in Gold).",
    es: "Extender {dias} día(s) (cobra la estadía en Oro).",
  },
  atualizado: { pt: "Anúncio atualizado.", en: "Listing updated.", es: "Anuncio actualizado." },
  removerQ: { pt: "Remover anúncio?", en: "Remove listing?", es: "¿Eliminar anuncio?" },
  remover: { pt: "Remover", en: "Remove", es: "Eliminar" },
  removerMsg: {
    pt: "{nome} sai do mercado e volta para a conta.",
    en: "{nome} leaves the market and goes back to the account.",
    es: "{nome} sale del mercado y vuelve a la cuenta.",
  },
  removido: { pt: "Anúncio removido.", en: "Listing removed.", es: "Anuncio eliminado." },
  nomeNv: { pt: "{nome} Nv {lv}", en: "{nome} Lv {lv}", es: "{nome} Nv {lv}" },
  oferendaQ: { pt: "Oferenda com {n} Pokémon?", en: "Offering with {n} Pokémon?", es: "¿Ofrenda con {n} Pokémon?" },
  sacrificarQ: { pt: "Sacrificar {n} Pokémon?", en: "Sacrifice {n} Pokémon?", es: "¿Sacrificar {n} Pokémon?" },
  girarOferenda: { pt: "Girar a Oferenda", en: "Spin the Offering", es: "Girar la Ofrenda" },
  sacrificar: { pt: "Sacrificar", en: "Sacrifice", es: "Sacrificar" },
  somem: {
    pt: (v: { nomes: string }) => <><b>Os Pokémon somem para sempre</b>: {v.nomes}.{" "}</>,
    en: (v: { nomes: string }) => <><b>The Pokémon are gone forever</b>: {v.nomes}.{" "}</>,
    es: (v: { nomes: string }) => <><b>Los Pokémon desaparecen para siempre</b>: {v.nomes}.{" "}</>,
  },
  trocaOferenda: {
    pt: "Em troca, a roleta sorteia pedras de evolução.",
    en: "In return, the wheel draws evolution stones.",
    es: "A cambio, la ruleta sortea piedras de evolución.",
  },
  trocaSacrificio: {
    pt: "Em troca, enchem a barra de boost de XP (só nota 3,5+ dá pontos).",
    en: "In return, they fill the XP boost bar (only score 3.5+ gives points).",
    es: "A cambio, llenan la barra de boost de XP (solo nota 3,5+ da puntos).",
  },
  oferendaGirada: { pt: "Oferenda girada.", en: "Offering spun.", es: "Ofrenda girada." },
  sacrificioFeito: { pt: "Sacrifício feito.", en: "Sacrifice done.", es: "Sacrificio hecho." },
  oferendaTitulo: { pt: "Oferenda e Sacrifício (manual)", en: "Offering and Sacrifice (manual)", es: "Ofrenda y Sacrificio (manual)" },
  soDepot: {
    pt: "Só Pokémon do Depot entram. Shiny, Coleção/travados, vitrine, equipe, ativo, inicial, P5, refinados, com TM ou item, lendários, formas especiais e os protegidos do jogo são sempre bloqueados.",
    en: "Only Depot Pokémon are allowed. Shiny, Collection/locked, showcase, team, active, starter, P5, refined, with TM or item, legendaries, special forms and the game's protected ones are always blocked.",
    es: "Solo entran Pokémon del Depot. Shiny, Colección/bloqueados, vitrina, equipo, activo, inicial, P5, refinados, con TM o ítem, legendarios, formas especiales y los protegidos del juego siempre se bloquean.",
  },
  atualizarLista: { pt: "Atualizar lista", en: "Refresh list", es: "Actualizar lista" },
  oferendaBtn: { pt: "Oferenda ({n}/5)", en: "Offering ({n}/5)", es: "Ofrenda ({n}/5)" },
  sacrificarBtn: { pt: "Sacrificar ({n}/50)", en: "Sacrifice ({n}/50)", es: "Sacrificar ({n}/50)" },
  boostResgatado: { pt: "Boost do Sacrifício resgatado.", en: "Sacrifice boost claimed.", es: "Boost del Sacrificio reclamado." },
  resgatarBoost: { pt: "Resgatar boost", en: "Claim boost", es: "Reclamar boost" },
  liberados: { pt: "{a} liberado(s) · {b} bloqueado(s)", en: "{a} allowed · {b} blocked", es: "{a} permitido(s) · {b} bloqueado(s)" },
  nota: { pt: "nota {n}", en: "score {n}", es: "nota {n}" },
  juntarGoldTitulo: { pt: "Transferir Gold (Banco)", en: "Transfer Gold (Bank)", es: "Transferir Oro (Banco)" },
  contasOrigem: { pt: "Contas de origem", en: "Source accounts", es: "Cuentas de origen" },
  consolidateIntro: {
    pt: () => (
      <>
        Envia, pelo Banco do jogo, o Gold <b>acima da reserva</b> de cada conta marcada para o nick de destino. A taxa de <b>15% é queimada</b>, o mínimo é {fmtInt(1000)} Gold por
        envio, as duas pontas precisam de nível 10 e <b>o envio não se desfaz</b>. Nada é enviado sem a sua confirmação.
      </>
    ),
    en: () => (
      <>
        Sends, through the game's Bank, the Gold <b>above the reserve</b> of each selected account to the target nick. The <b>15% fee is burned</b>, the minimum is {fmtInt(1000)} Gold per
        transfer, both ends need level 10 and <b>transfers can't be undone</b>. Nothing is sent without your confirmation.
      </>
    ),
    es: () => (
      <>
        Envía, por el Banco del juego, el Oro <b>por encima de la reserva</b> de cada cuenta marcada al nick de destino. La tasa del <b>15% se quema</b>, el mínimo es {fmtInt(1000)} Oro por
        envío, ambos extremos necesitan nivel 10 y <b>el envío no se deshace</b>. Nada se envía sin tu confirmación.
      </>
    ),
  },
  nickDestino: { pt: "Nick de destino", en: "Target nick", es: "Nick de destino" },
  reserva: { pt: "Reserva por conta (Gold que fica)", en: "Reserve per account (Gold to keep)", es: "Reserva por cuenta (Oro que se queda)" },
  marcarTodas: { pt: "Marcar todas", en: "Select all", es: "Marcar todas" },
  limpar: { pt: "Limpar", en: "Clear", es: "Limpiar" },
  simular: { pt: "Simular", en: "Simulate", es: "Simular" },
  enviarGold: { pt: "Enviar Gold", en: "Send Gold", es: "Enviar Oro" },
  thConta: { pt: "Conta", en: "Account", es: "Cuenta" },
  thSaldo: { pt: "Saldo", en: "Balance", es: "Saldo" },
  thEnvia: { pt: "Envia", en: "Sends", es: "Envía" },
  thTaxa: { pt: "Taxa", en: "Fee", es: "Tasa" },
  thChega: { pt: "Chega", en: "Arrives", es: "Llega" },
  thSituacao: { pt: "Situação", en: "Status", es: "Estado" },
  vaiEnviar: { pt: "vai enviar", en: "will send", es: "se enviará" },
  enviado: { pt: "Enviado", en: "Sent", es: "Enviado" },
  total: { pt: "Total", en: "Total", es: "Total" },
  totalMsg: {
    pt: (v: { label: string; amount: string; n: number; fee: string; net: string; alvo: string }) => (
      <>
        {v.label}: <b className="text-fg">{v.amount}</b> Gold de {v.n} conta(s) · taxa {v.fee} · chegam{" "}
        <b className="text-coin">{v.net}</b> em {v.alvo}
      </>
    ),
    en: (v: { label: string; amount: string; n: number; fee: string; net: string; alvo: string }) => (
      <>
        {v.label}: <b className="text-fg">{v.amount}</b> Gold from {v.n} account(s) · fee {v.fee} ·{" "}
        <b className="text-coin">{v.net}</b> arrive at {v.alvo}
      </>
    ),
    es: (v: { label: string; amount: string; n: number; fee: string; net: string; alvo: string }) => (
      <>
        {v.label}: <b className="text-fg">{v.amount}</b> Oro de {v.n} cuenta(s) · tasa {v.fee} · llegan{" "}
        <b className="text-coin">{v.net}</b> a {v.alvo}
      </>
    ),
  },
  confirmarTransf: { pt: "Confirmar transferência?", en: "Confirm transfer?", es: "¿Confirmar transferencia?" },
  enviar: { pt: "Enviar", en: "Send", es: "Enviar" },
  confirmMsg: {
    pt: (v: { amount: string; n: number; alvo: string; net: string; fee: string }) => (
      <>
        Enviar <b>{v.amount}</b> Gold de {v.n} conta(s) para <b>{v.alvo}</b>. Chegam {v.net}; a taxa de{" "}
        {v.fee} é queimada. <b>Confira o nick: o envio não se desfaz.</b>
      </>
    ),
    en: (v: { amount: string; n: number; alvo: string; net: string; fee: string }) => (
      <>
        Send <b>{v.amount}</b> Gold from {v.n} account(s) to <b>{v.alvo}</b>. {v.net} arrive; the{" "}
        {v.fee} fee is burned. <b>Double-check the nick: transfers can't be undone.</b>
      </>
    ),
    es: (v: { amount: string; n: number; alvo: string; net: string; fee: string }) => (
      <>
        Enviar <b>{v.amount}</b> Oro de {v.n} cuenta(s) a <b>{v.alvo}</b>. Llegan {v.net}; la tasa de{" "}
        {v.fee} se quema. <b>Revisa el nick: el envío no se deshace.</b>
      </>
    ),
  },
});

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** O dia do Prey vira às 18:00 de Brasília (21:00 UTC); formata o fim do ciclo no idioma e fuso do usuário. */
function formatPreyDay(dia: string, loc: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  if (!match) return dia;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 21, 0));
  return new Intl.DateTimeFormat(loc, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(dt);
}

function ToggleRow({
  label,
  desc,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  desc: React.ReactNode;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="tile flex items-center justify-between gap-3 px-3.5 py-3">
      <div className="min-w-0">
        <div className="text-sm font-medium leading-tight text-fg">{label}</div>
        <div className="mt-1 text-xs leading-relaxed text-mute">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
          checked ? "bg-brand" : "bg-line-strong"
        }`}
      >
        <span
          className={`inline-block size-4 rounded-full transition-transform ${
            checked ? "translate-x-6 bg-void" : "translate-x-1 bg-fg/70"
          }`}
        />
      </button>
    </div>
  );
}

function Section({ title, Icon, children, right }: { title: string; Icon: typeof Coins; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-line pt-4 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-fg">
          <Icon className="size-4 text-mute" aria-hidden /> {title}
        </h3>
        {right}
      </div>
      {children}
    </section>
  );
}

const inputCls = "w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm text-fg outline-none transition-colors focus:border-brand";

type Pending = { title: string; message: React.ReactNode; label: string; danger?: boolean; run: () => Promise<void> } | null;

/** Painel por conta com os recursos extras: auto-venda, prey, boss, vender no mercado, oferenda/sacrifício e eventos. */
export function FeaturesTab({ accId }: { accId: string }) {
  const t = useT();
  const loc = useLocale();
  const acc = useAccount(accId);
  const [view, setView] = useState<FeaturesView | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setView(await featuresApi.view(accId));
      setLoadErr(null);
    } catch (e) {
      setLoadErr(errMsg(e));
    }
  }, [accId]);

  useEffect(() => {
    void reload();
    const t = window.setInterval(() => void reload(), 5000);
    return () => window.clearInterval(t);
  }, [reload]);

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = (await fn()) as { confirmed?: boolean; ok?: boolean; error?: string } | undefined;
      if (r && r.ok === false) setMsg({ ok: false, text: r.error || t(m.recusou) });
      else if (ok) setMsg({ ok: true, text: r && r.confirmed === false ? t(m.naoConfirmou, { ok }) : ok });
      await reload();
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(null);
    }
  };

  const ask = (p: NonNullable<Pending>) => setPending(p);
  const runPending = async () => {
    if (!pending) return;
    setConfirmBusy(true);
    try {
      await pending.run();
    } finally {
      setConfirmBusy(false);
      setPending(null);
    }
  };

  if (!view) {
    return (
      <div className="flex items-center gap-2 text-sm text-mute">
        {loadErr ? <span className="text-danger">{loadErr}</span> : <><Loader2 className="size-4 animate-spin" /> {t(m.carregando)}</>}
      </div>
    );
  }
  const offline = !view.online;

  return (
    <div className="space-y-4">
      {offline && <p className="tile px-3 py-2 text-xs text-mute">{t(m.offline)}</p>}
      {msg && (
        <p className={`rounded-lg px-3 py-2 text-xs ${msg.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>{msg.text}</p>
      )}

      <Section title={t(m.automacaoExtra)} Icon={ShoppingBag}>
        <div className="grid gap-2 sm:grid-cols-2">
          <ToggleRow
            label={t(m.autoVendaLabel)}
            desc={t(m.autoVendaDesc)}
            checked={view.autoVendaDepot}
            disabled={offline || busy === "venda"}
            onToggle={() =>
              view.autoVendaDepot
                ? void act("venda", () => featuresApi.setAutoVenda(accId, false), t(m.autoVendaOff))
                : ask({
                    title: t(m.autoVendaAsk),
                    label: t(m.ligar),
                    message: t(m.autoVendaMsg),
                    run: () => act("venda", () => featuresApi.setAutoVenda(accId, true), t(m.autoVendaOn)),
                  })
            }
          />
          <ToggleRow
            label={t(m.preyAutoLabel)}
            desc={t(m.preyAutoDesc)}
            checked={view.autoPrey}
            disabled={busy === "prey-auto"}
            onToggle={() => void act("prey-auto", () => featuresApi.setAutoPrey(accId, !view.autoPrey))}
          />
        </div>
      </Section>

      <Section title={t(m.preyDia, { dia: formatPreyDay(view.prey.dia, loc) })} Icon={Target}>
        <div className="grid gap-2 sm:grid-cols-2">
          {Array.from({ length: 2 }, (_, i) => {
            const c = view.prey.cartelas[i];
            const locked = i >= view.prey.liberadas;
            return (
              <div key={i} className={`tile p-3 ${locked ? "opacity-50" : ""}`}>
                <div className="flex items-center justify-between text-sm font-semibold">
                  <span>{t(m.cartela, { n: i + 1 })}</span>
                  {c?.bonus && (
                    <span className="text-xs font-medium text-warning">
                      {PREY_BONUS_LABEL[c.bonus] ? t(PREY_BONUS_LABEL[c.bonus]) : c.bonus} {preyValueText(c.bonus, c.valor)} · {"★".repeat(c.est ?? 0)}
                    </span>
                  )}
                </div>
                {locked ? (
                  <p className="mt-1 text-xs text-mute">{t(m.bloqueada)}</p>
                ) : !c?.bonus ? (
                  <button className="btn mt-2 w-full" disabled={offline || busy === `roll${i}`} onClick={() => void act(`roll${i}`, () => featuresApi.preyRoll(accId, i), t(m.roletadaFeita))}>
                    {t(m.roletar)}
                  </button>
                ) : c.pk != null ? (
                  <p className="mt-1 text-xs text-mute">
                    {t(m.ativaEm, { nome: c.pkNome ?? `#${c.pk}` })}
                  </p>
                ) : (
                  <div className="mt-2">
                    <p className="mb-1 text-xs text-mute">{t(m.escolhaEspecie)}</p>
                    <div className="flex flex-wrap gap-1">
                      {c.opcoes.map((o) => (
                        <button
                          key={o.pokeId}
                          className="btn px-2 py-1 text-xs"
                          disabled={offline || busy === `pick${i}`}
                          onClick={() =>
                            ask({
                              title: t(m.escolherQ, { nome: o.nome }),
                              label: t(m.escolher),
                              danger: false,
                              message: <>{t(m.escolhaMsg)}</>,
                              run: () => act(`pick${i}`, () => featuresApi.preyChoose(accId, i, o.pokeId), t(m.cartelaOk, { n: i + 1, nome: o.nome })),
                            })
                          }
                        >
                          {o.nome}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      <BossSection accId={accId} view={view} busy={busy} act={act} ask={ask} offline={offline} />

      <MarketSection accId={accId} view={view} offline={offline} ask={ask} act={act} inventory={acc?.inventory?.items ?? []} />

      <DestroySection accId={accId} offline={offline} ask={ask} act={act} />

      <Section
        title={t(m.eventos)}
        Icon={Gift}
        right={
          <button
            type="button"
            aria-label={t(m.atualizarEventos)}
            title={t(m.atualizarEventos)}
            className="btn px-2 py-1 text-xs"
            onClick={() => void reload()}
          >
            <RefreshCw className="size-3" aria-hidden />
          </button>
        }
      >
        {view.events.length === 0 ? (
          <p className="text-xs text-mute">{t(m.semEventos)}</p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-auto text-xs">
            {view.events.map((e) => (
              <li key={e.id} className="flex gap-2 rounded-lg bg-tile px-2.5 py-1.5">
                <span className="shrink-0 tabular-nums text-mute">{new Date(e.ts).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" })}</span>
                <span className="text-fg">{e.text}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {typeof document !== "undefined" &&
        createPortal(
          <ConfirmDialog
            open={pending != null}
            title={pending?.title ?? ""}
            message={pending?.message ?? ""}
            confirmLabel={pending?.label}
            danger={pending?.danger ?? true}
            busy={confirmBusy}
            onConfirm={() => void runPending()}
            onCancel={() => setPending(null)}
          />,
          document.body,
        )}
    </div>
  );
}

type Act = (key: string, fn: () => Promise<unknown>, ok?: string) => Promise<void>;
type Ask = (p: NonNullable<Pending>) => void;

function BossSection({ accId, view, busy, act, ask, offline }: { accId: string; view: FeaturesView; busy: string | null; act: Act; ask: Ask; offline: boolean }) {
  const bosses = view.boss.bosses;
  const [key, setKey] = useState<string>(view.boss.autoKey ?? bosses[0]?.key ?? "");
  useEffect(() => {
    if (!key && bosses[0]) setKey(view.boss.autoKey ?? bosses[0].key);
  }, [bosses, key, view.boss.autoKey]);
  const sel = bosses.find((b) => b.key === key);
  const t = useT();
  return (
    <Section title="Boss" Icon={Crown}>
      {bosses.length === 0 ? (
        <p className="text-xs text-mute">{t(m.semBoss)}</p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label={t(m.escolherBoss)} className={`${inputCls} w-auto`} value={key} onChange={(e) => setKey(e.target.value)}>
              {bosses.map((b) => (
                <option key={b.key} value={b.key}>
                  {t(m.bossOpt, { nome: b.name, lv: b.minLevel, n: b.entries })}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              disabled={offline || !sel || !sel.levelOk || sel.entries < 1 || busy === "boss-enter"}
              onClick={() => void act("boss-enter", () => featuresApi.bossEnter(accId, key), t(m.entrando))}
            >
              {t(m.entrar)}
            </button>
            <button
              type="button"
              className="btn"
              disabled={offline || busy === "boss-leave"}
              onClick={() =>
                ask({
                  title: t(m.sairBossQ),
                  label: t(m.sair),
                  danger: true,
                  message: t(m.sairBossMsg),
                  run: () => act("boss-leave", () => featuresApi.bossLeave(accId), t(m.saindo)),
                })
              }
            >
              {t(m.sair)}
            </button>
          </div>
          {sel && (
            <p className="text-xs text-mute">
              {t(m.entrada, { qty: sel.entry.qty, item: sel.entry.name ?? t(m.itemN, { id: sel.entry.itemId }), have: fmtInt(sel.have) })}{!sel.levelOk && t(m.precisaNivel, { lv: sel.minLevel })}
            </p>
          )}
          <ToggleRow
            label={t(m.bossAutoLabel)}
            desc={
              view.boss.auto && view.boss.autoKey && view.boss.autoKey !== key
                ? t(m.bossOutro, { nome: bosses.find((b) => b.key === view.boss.autoKey)?.name ?? view.boss.autoKey })
                : t(m.bossAutoDesc)
            }
            checked={view.boss.auto}
            disabled={offline || !key || busy === "boss-auto"}
            onToggle={() => void act("boss-auto", () => featuresApi.bossAuto(accId, !view.boss.auto, view.boss.auto ? view.boss.autoKey ?? key : key))}
          />
        </div>
      )}
    </Section>
  );
}

function MarketSection({
  accId,
  view,
  offline,
  ask,
  act,
  inventory,
}: {
  accId: string;
  view: FeaturesView;
  offline: boolean;
  ask: Ask;
  act: Act;
  inventory: { id: number; name: string; qty: number }[];
}) {
  const t = useT();
  const [tipo, setTipo] = useState<"item" | "pokemon">("item");
  const [itemId, setItemId] = useState<number>(0);
  const [pokemonId, setPokemonId] = useState("");
  const [qtd, setQtd] = useState(1);
  const [preco, setPreco] = useState(0);
  const [moeda, setMoeda] = useState<"gold" | "orb">("gold");
  const [dias, setDias] = useState(view.market.diasMin);
  const [mine, setMine] = useState<Listing[] | null>(null);
  const [mineErr, setMineErr] = useState<string | null>(null);
  const [mineLoading, setMineLoading] = useState(false);
  const items = useMemo(() => inventory.filter((i) => i.qty > 0).sort((a, b) => a.name.localeCompare(b.name)), [inventory]);
  const item = items.find((i) => i.id === itemId);
  const min = moeda === "orb" ? view.market.precoMinOrb : view.market.precoMinGold;
  const units = tipo === "item" ? qtd : 1;
  const net = moeda === "gold" ? Math.floor(units * preco * (1 - view.market.taxaGoldPct / 100)) : null;
  const stay = tipo === "pokemon" ? view.market.taxaDiaria * dias : 0;
  const valid = preco >= min && (tipo === "item" ? !!item && qtd >= 1 && qtd <= item.qty : Number(pokemonId) > 0 && dias >= view.market.diasMin && dias <= view.market.diasMax);

  const loadMine = useCallback(async () => {
    setMineLoading(true);
    try {
      setMine((await marketApi.mine(numId(accId))).listings);
      setMineErr(null);
    } catch (e) {
      setMineErr(errMsg(e));
    } finally {
      setMineLoading(false);
    }
  }, [accId]);

  useEffect(() => {
    if (!offline) void loadMine();
  }, [offline, loadMine]);

  const submit = () => {
    const l: NewListing = tipo === "item" ? { tipo, itemId, qtd, preco, moeda } : { tipo, pokemonId: Number(pokemonId), qtd: 1, preco, moeda, dias };
    ask({
      title: t(m.publicarQ),
      label: t(m.publicar),
      message: (
        <>
          {t(m.publicarMsg, {
            what: tipo === "item" ? `${qtd}× ${item?.name}` : t(m.pokemonN, { id: pokemonId }),
            preco: fmtInt(preco),
            moeda: moeda === "orb" ? t(m.gemas) : t(m.gold),
            cada: tipo === "item" && qtd > 1,
          })}
          {net != null && t(m.voceRecebe, { net: fmtInt(net) })}
          {tipo === "pokemon" && t(m.estadia, { dias, stay: fmtInt(stay) })}
        </>
      ),
      run: () => act("mk-create", () => featuresApi.createListing(accId, l), t(m.publicado)).then(() => void loadMine()),
    });
  };

  return (
    <Section title={t(m.venderMercado)} Icon={Store}>
      <div className="tile grid gap-3 p-3 sm:grid-cols-2">
        <label className="text-xs text-mute">
          {t(m.tipo)}
          <select className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value as "item" | "pokemon")}>
            <option value="item">{t(m.item)}</option>
            <option value="pokemon">{t(m.pokemonExp)}</option>
          </select>
        </label>
        {tipo === "item" ? (
          <label className="text-xs text-mute">
            {t(m.item)}
            <select className={inputCls} value={itemId} onChange={(e) => setItemId(Number(e.target.value))}>
              <option value={0}>{t(m.escolha)}</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} (×{fmtInt(i.qty)})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="text-xs text-mute">
            {t(m.idPokemon)}
            <input className={inputCls} inputMode="numeric" value={pokemonId} onChange={(e) => setPokemonId(e.target.value.replace(/\D/g, ""))} />
          </label>
        )}
        {tipo === "item" ? (
          <label className="text-xs text-mute">
            {t(m.quantidade)}
            <input className={inputCls} type="number" min={1} max={item?.qty ?? 1} value={qtd} onChange={(e) => setQtd(Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
          </label>
        ) : (
          <label className="text-xs text-mute">
            {t(m.dias, { min: view.market.diasMin, max: view.market.diasMax, taxa: fmtShort(view.market.taxaDiaria) })}
            <input className={inputCls} type="number" min={view.market.diasMin} max={view.market.diasMax} value={dias} onChange={(e) => setDias(Math.floor(Number(e.target.value) || view.market.diasMin))} />
          </label>
        )}
        <div className="text-xs text-mute">
          <label htmlFor={`mk-price-${accId}`}>{t(m.preco, { un: tipo === "item" ? t(m.porUnidade) : "", min: fmtInt(min) })}</label>
          <div className="flex gap-1">
            <input id={`mk-price-${accId}`} className={inputCls} type="number" min={min} value={preco || ""} onChange={(e) => setPreco(Math.floor(Number(e.target.value) || 0))} />
            <select aria-label={t(m.moedaLabel)} className={`${inputCls} w-24`} value={moeda} onChange={(e) => setMoeda(e.target.value as "gold" | "orb")}>
              <option value="gold">{t(m.gold)}</option>
              <option value="orb">{t(m.gemas)}</option>
            </select>
          </div>
        </div>
        <div className="flex items-end justify-between gap-2 sm:col-span-2">
          <span className="text-xs text-mute">{net != null && preco > 0 ? t(m.recebe, { net: fmtInt(net), pct: view.market.taxaGoldPct }) : moeda === "orb" ? t(m.gemasTaxa) : ""}</span>
          <button type="button" className="btn" disabled={offline || !valid} onClick={submit}>
            {t(m.anunciar)}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-fg">{t(m.meusAnuncios)}</span>
        <button type="button" className="btn px-2 py-1 text-xs" disabled={offline || mineLoading} onClick={() => void loadMine()}>
          {mineLoading ? t(m.carregando) : t(m.atualizar)}
        </button>
      </div>
      {mineLoading && !mine && <p className="text-xs text-mute">{t(m.carregando)}</p>}
      {mineErr && <p className="text-xs text-danger">{mineErr}</p>}
      {mine && mine.length === 0 && <p className="text-xs text-mute">{t(m.nenhumAnuncio)}</p>}
      {mine && mine.length > 0 && (
        <ul className="space-y-1">
          {mine.map((l) => (
            <ListingRow key={l.id} l={l} accId={accId} ask={ask} act={act} offline={offline} reload={loadMine} diasMax={view.market.diasMax} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function ListingRow({ l, accId, ask, act, offline, reload, diasMax }: { l: Listing; accId: string; ask: Ask; act: Act; offline: boolean; reload: () => Promise<void>; diasMax: number }) {
  const [preco, setPreco] = useState(l.preco);
  const [dias, setDias] = useState(0);
  const t = useT();
  const name = l.tipo === "pokemon" ? `${String(l.ficha?.nome ?? "Pokémon")}${l.ficha?.level ? t(m.nv, { lv: l.ficha.level }) : ""}` : t(m.qtdItem, { qtd: l.qtd, id: l.itemId });
  const changed = preco !== l.preco || dias > 0;
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg bg-tile px-2.5 py-1.5 text-xs">
      <span className="min-w-0 flex-1 truncate text-fg">{name}</span>
      <input aria-label={t(m.precoItem, { nome: name })} className={`${inputCls} w-28 py-1 text-xs`} type="number" min={1} value={preco} onChange={(e) => setPreco(Math.floor(Number(e.target.value) || 0))} />
      <span className="text-mute">{l.moeda === "orb" ? t(m.gemas) : t(m.gold)}</span>
      {l.tipo === "pokemon" && (
        <input aria-label={t(m.diasEstender)} className={`${inputCls} w-16 py-1 text-xs`} type="number" min={0} max={diasMax} title={t(m.diasEstender)} value={dias} onChange={(e) => setDias(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
      )}
      <button
        type="button"
        className="btn px-2 py-1 text-xs"
        disabled={offline || !changed || preco < 1}
        onClick={() =>
          ask({
            title: t(m.salvarQ),
            label: t(m.salvar),
            danger: false,
            message: (
              <>
                {preco !== l.preco && t(m.novoPreco, { preco: fmtInt(preco) })}
                {dias > 0 && <>{t(m.estender, { dias })}</>}
              </>
            ),
            run: () =>
              act("mk-edit", () => featuresApi.editListing(accId, l.id, { ...(preco !== l.preco ? { preco, moeda: l.moeda } : {}), ...(dias > 0 ? { dias } : {}) }), t(m.atualizado)).then(() => void reload()),
          })
        }
      >
        {t(m.salvar)}
      </button>
      <button
        className="btn px-2 py-1 text-xs"
        disabled={offline}
        onClick={() =>
          ask({
            title: t(m.removerQ),
            label: t(m.remover),
            message: <>{t(m.removerMsg, { nome: name })}</>,
            run: () => act("mk-cancel", () => featuresApi.cancelListing(accId, l.id), t(m.removido)).then(() => void reload()),
          })
        }
      >
        {t(m.remover)}
      </button>
    </li>
  );
}

function DestroySection({ accId, offline, ask, act }: { accId: string; offline: boolean; ask: Ask; act: Act }) {
  const [rows, setRows] = useState<DestroyCandidate[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState<number[]>([]);
  const t = useT();
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows((await featuresApi.destroyCandidates(accId)).pokemons);
      setSel([]);
      setErr(null);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [accId]);
  useEffect(() => {
    if (!offline) void load();
  }, [offline, load]);
  const allowed = rows?.filter((r) => r.allowed) ?? [];
  const blocked = rows ? rows.length - allowed.length : 0;
  const names = (rows ?? []).filter((r) => sel.includes(r.id)).map((r) => t(m.nomeNv, { nome: r.nome ?? "#" + r.id, lv: r.level ?? "?" }));
  const run = (kind: "oferenda" | "sacrificio") =>
    ask({
      title: kind === "oferenda" ? t(m.oferendaQ, { n: sel.length }) : t(m.sacrificarQ, { n: sel.length }),
      label: kind === "oferenda" ? t(m.girarOferenda) : t(m.sacrificar),
      message: (
        <>
          {t(m.somem, { nomes: names.join(", ") })}
          {kind === "oferenda" ? t(m.trocaOferenda) : t(m.trocaSacrificio)}
        </>
      ),
      run: () =>
        act(kind, () => (kind === "oferenda" ? featuresApi.oferenda(accId, sel) : featuresApi.sacrificio(accId, sel)), kind === "oferenda" ? t(m.oferendaGirada) : t(m.sacrificioFeito)).then(() => void load()),
    });
  return (
    <Section title={t(m.oferendaTitulo)} Icon={Flame}>
      <p className="text-xs text-mute">{t(m.soDepot)}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={offline || loading} onClick={() => void load()}>
          {loading ? t(m.carregando) : t(m.atualizarLista)}
        </button>
        <button type="button" className="btn" disabled={offline || sel.length < 1 || sel.length > 5} onClick={() => run("oferenda")}>
          {t(m.oferendaBtn, { n: sel.length })}
        </button>
        <button type="button" className="btn" disabled={offline || sel.length < 1 || sel.length > 50} onClick={() => run("sacrificio")}>
          {t(m.sacrificarBtn, { n: sel.length })}
        </button>
        <button type="button" className="btn" disabled={offline} onClick={() => void act("sac-resgatar", () => featuresApi.sacrificioResgatar(accId), t(m.boostResgatado))}>
          {t(m.resgatarBoost)}
        </button>
      </div>
      {loading && !rows && <p className="text-xs text-mute">{t(m.carregando)}</p>}
      {err && <p className="text-xs text-danger">{err}</p>}
      {rows && (
        <>
          <p className="text-xs text-mute">
            {t(m.liberados, { a: allowed.length, b: blocked })}
          </p>
          <ul className="grid max-h-60 gap-1 overflow-auto sm:grid-cols-2">
            {allowed.map((r) => (
              <li key={r.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-tile px-2.5 py-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={sel.includes(r.id)}
                    onChange={(e) => setSel((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))}
                  />
                  <span className="flex-1 truncate text-fg">
                    {t(m.nomeNv, { nome: r.nome ?? `#${r.id}`, lv: r.level ?? "?" })}
                  </span>
                  {r.nota != null && <span className="text-mute">{t(m.nota, { n: fmtDec(Number(r.nota), 2) })}</span>}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

/** Rótulo de cada situação devolvida pelo núcleo (o valor em si continua igual na lógica). */
const STATUS_LABEL: Record<string, { pt: string; en: string; es: string }> = {
  skip: { pt: "skip", en: "skip", es: "omitida" },
  enviado: { pt: "enviado", en: "sent", es: "enviado" },
  recusado: { pt: "recusado", en: "refused", es: "rechazado" },
  timeout: { pt: "timeout", en: "timeout", es: "tiempo agotado" },
  incerto: { pt: "incerto", en: "uncertain", es: "incierto" },
  offline: { pt: "offline", en: "offline", es: "offline" },
};

/** "Juntar coins": envia o ouro acima da reserva de várias contas para um nick (Banco do jogo, taxa de 15% queimada). */
export function ConsolidateCoinsPanel() {
  const t = useT();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const [target, setTarget] = useState("");
  const [reserve, setReserve] = useState(100_000);
  const [sel, setSel] = useState<string[]>([]);
  const [plan, setPlan] = useState<{ rows: ConsolidateRow[]; total: ConsolidateTotal } | null>(null);
  const [results, setResults] = useState<{ rows: ConsolidateRow[]; total: ConsolidateTotal } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const nums = sel.map(numId);
  const nickOk = /^[a-zA-Z0-9_]{3,16}$/.test(target.trim());

  const preview = async () => {
    setBusy(true);
    setErr(null);
    setResults(null);
    try {
      const r = await featuresApi.consolidatePreview(target.trim(), nums, reserve);
      setPlan({ rows: r.plan, total: r.total });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await featuresApi.consolidate(target.trim(), nums, reserve);
      setResults({ rows: r.results, total: r.total });
      setPlan(null);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };
  const rows = results?.rows ?? plan?.rows ?? [];
  const total = results?.total ?? plan?.total;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
        <Coins className="size-4 text-coin" aria-hidden />
        {t(m.juntarGoldTitulo)}
      </div>
      <p className="text-xs text-mute">{t(m.consolidateIntro)}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-mute">
          {t(m.nickDestino)}
          <input className={inputCls} value={target} maxLength={16} onChange={(e) => { setTarget(e.target.value); setPlan(null); }} list="consolidate-nicks" />
          <datalist id="consolidate-nicks">
            {ids.map((id) => accounts[id] && <option key={id} value={accounts[id].nick} />)}
          </datalist>
        </label>
        <label className="text-xs text-mute">
          {t(m.reserva)}
          <input className={inputCls} type="number" min={0} value={reserve} onChange={(e) => { setReserve(Math.max(0, Math.floor(Number(e.target.value) || 0))); setPlan(null); }} />
        </label>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className="btn px-2 py-1 text-xs" onClick={() => { setSel(ids.filter((id) => accounts[id]?.nick.toLowerCase() !== target.trim().toLowerCase())); setPlan(null); }}>
            {t(m.marcarTodas)}
          </button>
          <button type="button" className="btn px-2 py-1 text-xs" onClick={() => { setSel([]); setPlan(null); }}>
            {t(m.limpar)}
          </button>
        </div>
        <div role="group" aria-label={t(m.contasOrigem)} className="flex flex-wrap gap-1.5">
          {ids.map((id) => {
            const a = accounts[id];
            if (!a) return null;
            const on = sel.includes(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                data-active={on || undefined}
                className="btn px-2.5 py-1 text-xs"
                onClick={() => { setSel((s) => (on ? s.filter((x) => x !== id) : [...s, id])); setPlan(null); }}
              >
                {on && <Check className="size-3.5 shrink-0" aria-hidden />}
                <span>{a.nick} · {fmtShort(a.gold)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn" disabled={busy || !nickOk || sel.length === 0} onClick={() => void preview()}>
          {t(m.simular)}
        </button>
        <button
          type="button"
          className="btn" data-active="true"
          disabled={busy || !plan || plan.total.accounts === 0}
          onClick={() => setConfirm(true)}
        >
          {t(m.enviarGold)}
        </button>
      </div>
      {err && <p className="text-xs text-danger">{err}</p>}
      {rows.length > 0 && (
        <div className="overflow-auto rounded-lg border border-line">
          <table className="w-full text-xs">
            <thead className="bg-tile text-left text-mute">
              <tr>
                <th className="px-2 py-1.5">{t(m.thConta)}</th>
                <th className="px-2 py-1.5 text-right">{t(m.thSaldo)}</th>
                <th className="px-2 py-1.5 text-right">{t(m.thEnvia)}</th>
                <th className="px-2 py-1.5 text-right">{t(m.thTaxa)}</th>
                <th className="px-2 py-1.5 text-right">{t(m.thChega)}</th>
                <th className="px-2 py-1.5">{t(m.thSituacao)}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.account} className="border-t border-line">
                  <td className="px-2 py-1.5 text-fg">{r.nick ?? r.account}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{fmtInt(r.gold)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{r.amount ? fmtInt(r.amount) : "—"}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{r.amount ? fmtInt(r.fee || bankFee(r.amount)) : "—"}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{r.amount ? fmtInt(r.net) : "—"}</td>
                  <td className={`px-2 py-1.5 ${r.status === "enviado" || r.status === "ok" ? "text-success" : r.status === "skip" ? "text-mute" : "text-danger"}`}>
                    {r.status === "ok" ? t(m.vaiEnviar) : STATUS_LABEL[r.status] ? t(STATUS_LABEL[r.status]) : r.status}
                    {r.detail ? ` · ${r.detail}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total && (
        <p className="text-xs text-mute">
          {t(m.totalMsg, {
            label: results ? t(m.enviado) : t(m.total),
            amount: fmtInt(total.amount),
            n: total.accounts,
            fee: fmtInt(total.fee),
            net: fmtInt(total.net),
            alvo: target.trim(),
          })}
        </p>
      )}
      {typeof document !== "undefined" &&
        createPortal(
          <ConfirmDialog
            open={confirm}
            title={t(m.confirmarTransf)}
            confirmLabel={t(m.enviar)}
            busy={busy}
            message={
              plan ? (
                t(m.confirmMsg, {
                  amount: fmtInt(plan.total.amount),
                  n: plan.total.accounts,
                  alvo: target.trim(),
                  net: fmtInt(plan.total.net),
                  fee: fmtInt(plan.total.fee),
                })
              ) : (
                ""
              )
            }
            onConfirm={() => void send()}
            onCancel={() => setConfirm(false)}
          />,
          document.body,
        )}
    </div>
  );
}
