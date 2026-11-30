import { AnimatePresence } from "framer-motion";
import { Bell, Check, ChevronDown, Crosshair, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Check2, Labeled, Modal, Notice } from "@/components/SettingsView";
import { TypeChip } from "@/components/HuntRow";
import { ItemSprite, PokemonSprite } from "@/components/Sprites";
import { Coin, ConfirmDialog } from "@/components/ui";
import { MOEDA_LABEL, type LogRow, type MarketItem, type Moeda, type Rule, type RuleSpec, marketApi, ruleAccountIds } from "@/lib/market";
import { type Creature, useCreatures } from "@/lib/actions";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { fmtInt } from "@/lib/utils";
import { useItemLabel } from "@/lib/lang";
import { CurrencyToggle, ErrorBox, Loading, Seg, errMsg, fmtWhen, useAsync } from "./shared";
import { type StrMsg, msgs, useT } from "@/lib/i18n";

const m = msgs({
  item: { pt: "Item", en: "Item", es: "Artículo" },
  carregandoItens: { pt: "Carregando a lista de itens…", en: "Loading the item list…", es: "Cargando la lista de artículos…" },
  itemPh: { pt: "Digite o nome. Ex.: Sun Stone", en: "Type the name. E.g.: Sun Stone", es: "Escribe el nombre. Ej.: Sun Stone" },
  itensEncontrados: { pt: "Itens encontrados", en: "Items found", es: "Artículos encontrados" },
  semAnuncio: { pt: "sem anúncio", en: "no listings", es: "sin anuncios" },
  nenhumItem: { pt: "Nenhum item com esse nome.", en: "No items with that name.", es: "Ningún artículo con ese nombre." },
  menorAgora: {
    pt: (v: { cls: string; n: string; unit: string }) => <>Menor preço agora: <b className={v.cls}>{v.n}</b> {v.unit}</>,
    en: (v: { cls: string; n: string; unit: string }) => <>Lowest price now: <b className={v.cls}>{v.n}</b> {v.unit}</>,
    es: (v: { cls: string; n: string; unit: string }) => <>Precio más bajo ahora: <b className={v.cls}>{v.n}</b> {v.unit}</>,
  },
  media7: { pt: " · média de 7 dias {n}", en: " · 7-day average {n}", es: " · promedio de 7 días {n}" },
  nenhumAnuncio: { pt: "Nenhum anúncio em {unit} agora.", en: "No listings in {unit} right now.", es: "Ningún anuncio en {unit} ahora." },
  nomePokemon: { pt: "Nome do Pokémon", en: "Pokémon name", es: "Nombre del Pokémon" },
  nenhumPokemon: {
    pt: "Nenhum Pokémon com esse nome, mas a busca ainda funciona com o que você digitou.",
    en: "No Pokémon with that name, but the search still works with what you typed.",
    es: "Ningún Pokémon con ese nombre, pero la búsqueda sigue funcionando con lo que escribiste.",
  },
  pedaco: { pt: "Dá para digitar só um pedaço do nome.", en: "You can type just part of the name.", es: "Puedes escribir solo una parte del nombre." },
  pokemonPh: { pt: "Digite o nome. Ex.: Pikachu", en: "Type the name. E.g.: Pikachu", es: "Escribe el nombre. Ej.: Pikachu" },
  pokemonEncontrados: { pt: "Pokémon encontrados", en: "Pokémon found", es: "Pokémon encontrados" },
  faltaItem: { pt: "escolher o item", en: "choose the item", es: "elegir el artículo" },
  faltaPokemon: { pt: "escolher o Pokémon (ou marcar Qualquer Pokémon)", en: "choose the Pokémon (or check Any Pokémon)", es: "elegir el Pokémon (o marcar Cualquier Pokémon)" },
  faltaPreco: { pt: "definir o preço máximo", en: "set the maximum price", es: "definir el precio máximo" },
  faltaConta: { pt: "marcar ao menos uma conta", en: "check at least one account", es: "marcar al menos una cuenta" },
  editarRegra: { pt: "Editar regra", en: "Edit rule", es: "Editar regla" },
  novaRegra: { pt: "Nova regra", en: "New rule", es: "Nueva regla" },
  oQueFaz: { pt: "O que a regra faz", en: "What the rule does", es: "Qué hace la regla" },
  regraCompra: { pt: "Regra de compra automática", en: "Automatic purchase rule", es: "Regla de compra automática" },
  regraAviso: { pt: "Regra de aviso nos canais", en: "Channel alert rule", es: "Regla de aviso en los canales" },
  gasta: {
    pt: () => <>Esta regra <b>gasta de verdade</b>, e só compra com a Compra automática ligada. Perder o sorteio da liberação não custa nada.</>,
    en: () => <>This rule <b>spends for real</b>, and only buys with Automatic purchase turned on. Losing the release draw costs nothing.</>,
    es: () => <>Esta regla <b>gasta de verdad</b>, y solo compra con la Compra automática activada. Perder el sorteo de la liberación no cuesta nada.</>,
  },
  semOrcamento: { pt: " Sem orçamento diário, cada conta compra até acabar o saldo.", en: " Without a daily budget, each account buys until its balance runs out.", es: " Sin presupuesto diario, cada cuenta compra hasta agotar el saldo." },
  gemasReal: { pt: " Gemas valem dinheiro real: prefira definir um orçamento pequeno.", en: " Gems are worth real money: better set a small budget.", es: " Las gemas valen dinero real: mejor define un presupuesto pequeño." },
  oQueAcompanhar: { pt: "O que acompanhar", en: "What to watch", es: "Qué seguir" },
  tipoAnuncio: { pt: "Tipo de anúncio", en: "Listing type", es: "Tipo de anuncio" },
  pokemon: { pt: "Pokémon", en: "Pokémon", es: "Pokémon" },
  qualPokemon: { pt: "Qual Pokémon", en: "Which Pokémon", es: "Qué Pokémon" },
  umPokemon: { pt: "Um Pokémon", en: "One Pokémon", es: "Un Pokémon" },
  qualquerPokemon: { pt: "Qualquer Pokémon", en: "Any Pokémon", es: "Cualquier Pokémon" },
  valePara: {
    pt: () => <>Vale para <b className="text-fg">qualquer Pokémon</b> que apareça dentro do preço máximo. Se quiser, restrinja nos filtros abaixo.</>,
    en: () => <>Applies to <b className="text-fg">any Pokémon</b> that shows up within the maximum price. If you want, narrow it down with the filters below.</>,
    es: () => <>Aplica a <b className="text-fg">cualquier Pokémon</b> que aparezca dentro del precio máximo. Si quieres, restríngelo con los filtros de abajo.</>,
  },
  filtros: { pt: "Filtros", en: "Filters", es: "Filtros" },
  emUso: { pt: "(em uso)", en: "(in use)", es: "(en uso)" },
  opcional: { pt: "(opcional)", en: "(optional)", es: "(opcional)" },
  tipo: { pt: "Tipo", en: "Type", es: "Tipo" },
  qualquer: { pt: "Qualquer", en: "Any", es: "Cualquiera" },
  ivMin: { pt: "IV mínimo (%)", en: "Minimum IV (%)", es: "IV mínimo (%)" },
  nivelMin: { pt: "Nível mínimo", en: "Minimum level", es: "Nivel mínimo" },
  soShiny: { pt: "✨ Só shiny", en: "✨ Shiny only", es: "✨ Solo shiny" },
  soP5: { pt: "Só P5", en: "P5 only", es: "Solo P5" },
  ateQuanto: { pt: "Até quanto pagar", en: "How much to pay", es: "Hasta cuánto pagar" },
  avisarAte: { pt: "Avisar quando o preço for até", en: "Alert when price is up to", es: "Avisar cuando el precio sea hasta" },
  moeda: { pt: "Moeda", en: "Currency", es: "Moneda" },
  precoMax: { pt: "Preço máximo por unidade ({unit})", en: "Maximum price per unit ({unit})", es: "Precio máximo por unidad ({unit})" },
  precoMaxPoke: { pt: "Preço máximo ({unit})", en: "Maximum price ({unit})", es: "Precio máximo ({unit})" },
  digitePreco: { pt: "Digite o valor", en: "Enter amount", es: "Ingresa el valor" },
  menorHint: { pt: "Menor preço atual: {v} {unit}", en: "Current lowest price: {v} {unit}", es: "Precio más bajo actual: {v} {unit}" },
  abaixoMedia: { pt: "…ou % abaixo da média de 7 dias", en: "…or % below the 7-day average", es: "…o % por debajo del promedio de 7 días" },
  menorDosDois: { pt: "Vale o menor dos dois.", en: "The lower of the two applies.", es: "Vale el menor de los dos." },
  ex20: { pt: "Ex.: 20", en: "E.g.: 20", es: "Ej.: 20" },
  atalhos: { pt: "Atalhos de preço", en: "Price shortcuts", es: "Atajos de precio" },
  usar: { pt: "Usar:", en: "Use:", es: "Usar:" },
  oMenor: { pt: "o menor preço", en: "the lowest price", es: "el precio más bajo" },
  abaixo10: { pt: "10% abaixo", en: "10% below", es: "10% menos" },
  abaixo20: { pt: "20% abaixo", en: "20% below", es: "20% menos" },
  quemCompra: { pt: "Quem compra", en: "Who buys", es: "Quién compra" },
  orcamento: { pt: "Orçamento por dia ({unit}), opcional", en: "Daily budget ({unit}), optional", es: "Presupuesto diario ({unit}), opcional" },
  orcCada: {
    pt: "Vale para cada conta marcada. Vazio = sem limite, só o saldo da conta.",
    en: "Applies to each checked account. Empty = no limit, just the account balance.",
    es: "Vale para cada cuenta marcada. Vacío = sin límite, solo el saldo de la cuenta.",
  },
  orcMax: {
    pt: "O máximo que a regra gasta por dia. Vazio = sem limite, só o saldo da conta.",
    en: "The most the rule spends per day. Empty = no limit, just the account balance.",
    es: "Lo máximo que la regla gasta por día. Vacío = sin límite, solo el saldo de la cuenta.",
  },
  semLimite: { pt: "Sem limite", en: "No limit", es: "Sin límite" },
  maisOpcoes: { pt: "Mais opções", en: "More options", es: "Más opciones" },
  maxUnidades: { pt: "Máximo de unidades por compra", en: "Maximum units per purchase", es: "Máximo de unidades por compra" },
  maxUnidadesHint: { pt: "Vazio = sem limite (até o orçamento).", en: "Empty = no limit (up to the budget).", es: "Vacío = sin límite (hasta el presupuesto)." },
  conferir: { pt: "Conferir o mercado a cada (segundos)", en: "Check the market every (seconds)", es: "Revisar el mercado cada (segundos)" },
  de5a600: { pt: "De 5 a 600.", en: "From 5 to 600.", es: "De 5 a 600." },
  regraLigada: { pt: "Regra ligada", en: "Rule on", es: "Regla activada" },
  falta: { pt: "Falta {v}.", en: "Still need to: {v}.", es: "Falta {v}." },
  conjE: { pt: "e", en: "and", es: "y" },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  salvando: { pt: "Salvando…", en: "Saving…", es: "Guardando…" },
  salvarRegra: { pt: "Salvar regra", en: "Save rule", es: "Guardar regla" },
  contasCompram: { pt: "Contas que compram", en: "Buying accounts", es: "Cuentas que compran" },
  marqueContas: { pt: "Marque as contas que vão tentar comprar.", en: "Check the accounts that will try to buy.", es: "Marca las cuentas que intentarán comprar." },
  limpar: { pt: "Limpar", en: "Clear", es: "Limpiar" },
  marcarTodas: { pt: "Marcar todas", en: "Check all", es: "Marcar todas" },
  asContas: {
    pt: "As {n} contas tentam o mesmo anúncio ao mesmo tempo: mais chances no sorteio da liberação.",
    en: "The {n} accounts try the same listing at the same time: better odds in the release draw.",
    es: "Las {n} cuentas intentan el mismo anuncio a la vez: más chances en el sorteo de la liberación.",
  },
  marqueMais: {
    pt: "Marque mais de uma para todas tentarem o mesmo anúncio ao mesmo tempo.",
    en: "Check more than one so they all try the same listing at the same time.",
    es: "Marca más de una para que todas intenten el mismo anuncio a la vez.",
  },
  regraLabel: { pt: "Regra {v}", en: "Rule {v}", es: "Regla {v}" },
  ligada: { pt: "Ligada", en: "On", es: "Activada" },
  desligada: { pt: "Desligada", en: "Off", es: "Desactivada" },
  compraAte: { pt: "Compra até", en: "Buys up to", es: "Compra hasta" },
  avisaAte: { pt: "Avisa até", en: "Alerts up to", es: "Avisa hasta" },
  ou: { pt: "ou ", en: "or ", es: "o " },
  pctAbaixo: { pt: "{n}% abaixo da média", en: "{n}% below average", es: "{n}% por debajo del promedio" },
  nenhumaConta: { pt: "Nenhuma conta marcada", en: "No accounts checked", es: "Ninguna cuenta marcada" },
  gastoHoje: { pt: "Gasto hoje", en: "Spent today", es: "Gastado hoy" },
  gastoSemLimite: { pt: "Gasto hoje · sem limite", en: "Spent today · no limit", es: "Gastado hoy · sin límite" },
  gastoDeHoje: { pt: "Gasto de hoje", en: "Today's spending", es: "Gasto de hoy" },
  orcPorConta: { pt: "Orçamento de {n} por conta.", en: "Budget of {n} per account.", es: "Presupuesto de {n} por cuenta." },
  ultimaVez: { pt: "Última vez: {v}", en: "Last time: {v}", es: "Última vez: {v}" },
  naoDisparou: { pt: "Ainda não disparou", en: "Hasn't fired yet", es: "Aún no se ha disparado" },
  editarRegraNm: { pt: "Editar regra {v}", en: "Edit rule {v}", es: "Editar regla {v}" },
  editar: { pt: "Editar", en: "Edit", es: "Editar" },
  excluirRegraNm: { pt: "Excluir regra {v}", en: "Delete rule {v}", es: "Eliminar regla {v}" },
  excluir: { pt: "Excluir", en: "Delete", es: "Eliminar" },
  excluirTitle: { pt: "Excluir regra?", en: "Delete rule?", es: "¿Eliminar regla?" },
  excluirMsg: { pt: "A regra \"{v}\" será apagada.", en: "The rule \"{v}\" will be deleted.", es: "La regla \"{v}\" se eliminará." },
  nadaAinda: { pt: "Nada aconteceu ainda.", en: "Nothing has happened yet.", es: "Aún no ha pasado nada." },
  ultimasCompras: { pt: "Últimas compras", en: "Latest purchases", es: "Últimas compras" },
  contaN: { pt: "Conta {n}", en: "Account {n}", es: "Cuenta {n}" },
  compraAuto: { pt: "Compra automática", en: "Automatic purchase", es: "Compra automática" },
  nenhumaRegraAtiva: { pt: "nenhuma regra de compra ativa", en: "no active purchase rules", es: "ninguna regla de compra activa" },
  regrasComprando: {
    pt: (v: { n: number }) => `${v.n} regra${v.n > 1 ? "s" : ""} comprando`,
    en: (v: { n: number }) => `${v.n} rule${v.n > 1 ? "s" : ""} buying`,
    es: (v: { n: number }) => `${v.n} regla${v.n > 1 ? "s" : ""} comprando`,
  },
  nadaSozinho: { pt: "nada é comprado sozinho; os avisos continuam", en: "nothing is bought automatically; alerts keep going", es: "no se compra nada solo; los avisos continúan" },
  desligar: { pt: "Desligar", en: "Turn off", es: "Desactivar" },
  ligar: { pt: "Ligar", en: "Turn on", es: "Activar" },
  regras: { pt: "Regras", en: "Rules", es: "Reglas" },
  nenhumaRegra: {
    pt: () => <>Nenhuma regra ainda. Crie uma para ser avisado nos seus canais de notificação (Discord / Telegram), ou para comprar sozinho quando o preço estiver bom.<br />Dica: abra um item na aba Comprar e use <b>Avisar</b> ou <b>Comprar sozinho</b>.</>,
    en: () => <>No rules yet. Create one to get alerts on your notification channels (Discord / Telegram), or to buy automatically when the price is right.<br />Tip: open an item in the Buy tab and use <b>Alert me</b> or <b>Auto-buy</b>.</>,
    es: () => <>Aún no hay reglas. Crea una para recibir avisos en tus canales de notificación (Discord / Telegram), o para comprar solo cuando el precio esté bien.<br />Consejo: abre un artículo en la pestaña Comprar y usa <b>Avisarme</b> o <b>Comprar solo</b>.</>,
  },
  ligarTitle: { pt: "Ligar a compra automática?", en: "Turn on automatic purchase?", es: "¿Activar la compra automática?" },
  ligarMsg: {
    pt: "As regras de compra passam a comprar sozinhas, dentro do preço máximo e do orçamento diário de cada uma. Perder o sorteio da liberação não custa nada. Você pode desligar aqui a qualquer momento.",
    en: "Purchase rules will start buying on their own, within each one's maximum price and daily budget. Losing the release draw costs nothing. You can turn it off here at any time.",
    es: "Las reglas de compra empiezan a comprar solas, dentro del precio máximo y del presupuesto diario de cada una. Perder el sorteo de la liberación no cuesta nada. Puedes desactivarla aquí en cualquier momento.",
  },
});

const ELEMENTS = ["", "NORMAL", "FIRE", "WATER", "GRASS", "ELECTRIC", "ICE", "FIGHTING", "POISON", "GROUND", "FLYING", "PSYCHIC", "BUG", "ROCK", "GHOST", "DRAGON", "DARK", "STEEL", "FAIRY"];

export const emptySpec = (over: Partial<RuleSpec> = {}): RuleSpec => ({
  target: "item",
  item_id: null,
  moeda: "gold",
  max_price: 0,
  below_avg_pct: 0,
  busca: "",
  elemento: "",
  so_shiny: false,
  so_p5: false,
  iv_min: null,
  nivel_min: null,
  account_ids: [],
  qty_max: 0,
  budget_daily: 0,
  poll_s: 10,
  ...over,
});

const clampOrNull = (s: string, lo: number, hi: number) => (s.replace(/\D/g, "") === "" ? null : Math.min(hi, Math.max(lo, Number(s.replace(/\D/g, "")))));
const digits = (s: string) => Math.max(0, Math.floor(Number(s.replace(/\D/g, "")) || 0));
const floorOf = (it: MarketItem | undefined, m: Moeda) => (it ? (m === "orb" ? it.minOrb : it.minGold) : null);
const avgOf = (it: MarketItem | undefined, m: Moeda) => (it ? (m === "orb" ? it.avgOrb : it.avgGold) : null);
const joinList = (items: string[], conj: string) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} ${conj} ${items[items.length - 1]}`;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 border-t border-line pt-3.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Campo numérico com ponto de milhar (4.899.999), para valores grandes ficarem legíveis. */
function MoneyField({ value, onChange, placeholder }: { value: number; onChange: (n: number) => void; placeholder?: string }) {
  return <input className="field w-full tnum" inputMode="numeric" autoComplete="off" value={value ? fmtInt(value) : ""} placeholder={placeholder} onChange={(e) => onChange(digits(e.target.value))} />;
}

/** Escolha do item: busca por nome, mostra o menor preço de cada um na moeda escolhida. */
function ItemPicker({ items, loading, text, onText, selected, moeda, onPick }: { items: MarketItem[]; loading: boolean; text: string; onText: (t: string) => void; selected?: MarketItem; moeda: Moeda; onPick: (i: MarketItem) => void }) {
  const t = useT();
  const L = useItemLabel();
  const q = text.trim().toLowerCase();
  const matches = useMemo(() => (q && !selected ? items.filter((i) => i.name.toLowerCase().includes(q) || L(i.name, i.id).toLowerCase().includes(q)).slice(0, 6) : []), [items, q, selected, L]);
  const unit = t(MOEDA_LABEL[moeda]);
  return (
    <div className="space-y-2">
      <Labeled label={t(m.item)} hint={loading ? t(m.carregandoItens) : undefined}>
        <input className="field w-full" value={text} onChange={(e) => onText(e.target.value)} placeholder={t(m.itemPh)} autoComplete="off" enterKeyHint="search" />
      </Labeled>
      {matches.length > 0 && (
        <ul className="tile divide-y divide-line overflow-hidden" aria-label={t(m.itensEncontrados)}>
          {matches.map((i) => {
            const f = floorOf(i, moeda);
            return (
              <li key={i.id}>
                <button type="button" className="flex min-h-12 w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-raised" onClick={() => onPick(i)}>
                  <span className="grid size-8 shrink-0 place-items-center">
                    <ItemSprite icon={i.icon} size={28} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{L(i.name, i.id)}</span>
                  <span className="tnum shrink-0 text-xs text-mute">{f ? `${fmtInt(f)} ${unit}` : t(m.semAnuncio)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q && !selected && !loading && matches.length === 0 && <p className="text-xs text-mute">{t(m.nenhumItem)}</p>}
      {selected && (
        <div className="tile flex items-center gap-3 px-3 py-2.5" aria-live="polite">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-raised">
            <ItemSprite icon={selected.icon} size={34} alt="" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold leading-tight">{L(selected.name, selected.id)}</p>
            {floorOf(selected, moeda) ? (
              <p className="mt-0.5 text-xs text-mute">
                {t(m.menorAgora, { cls: `tnum text-sm font-semibold ${moeda === "gold" ? "text-coin" : "text-fg"}`, n: fmtInt(floorOf(selected, moeda) ?? 0), unit })}
                {avgOf(selected, moeda) ? <span className="tnum">{t(m.media7, { n: fmtInt(Math.round(avgOf(selected, moeda) ?? 0)) })}</span> : null}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-mute">{t(m.nenhumAnuncio, { unit })}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Escolha do Pokémon: busca pelo nome, com sprite e tipos de cada um (dá para digitar só um pedaço do nome). */
function PokemonPicker({ creatures, value, onChange }: { creatures: Record<string, Creature> | null; value: string; onChange: (v: string) => void }) {
  const tt = useT();
  const list = useMemo(() => {
    const seen = new Map<string, Creature>();
    for (const c of Object.values(creatures ?? {})) if (c?.n && !seen.has(c.n.toLowerCase())) seen.set(c.n.toLowerCase(), c);
    return [...seen.values()].sort((a, b) => a.n.localeCompare(b.n));
  }, [creatures]);
  const q = value.trim().toLowerCase();
  const exact = q ? list.find((c) => c.n.toLowerCase() === q) : undefined;
  const matches = useMemo(() => (q && !exact ? list.filter((c) => c.n.toLowerCase().includes(q)).slice(0, 6) : []), [list, q, exact]);
  return (
    <div className="space-y-2">
      <Labeled label={tt(m.nomePokemon)} hint={!exact && q && matches.length === 0 ? tt(m.nenhumPokemon) : tt(m.pedaco)}>
        <input className="field w-full" value={value} onChange={(e) => onChange(e.target.value)} placeholder={tt(m.pokemonPh)} maxLength={40} autoComplete="off" enterKeyHint="search" />
      </Labeled>
      {matches.length > 0 && (
        <ul className="tile divide-y divide-line overflow-hidden" aria-label={tt(m.pokemonEncontrados)}>
          {matches.map((c) => (
            <li key={c.n}>
              <button type="button" className="flex min-h-12 w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-raised" onClick={() => onChange(c.n)}>
                <PokemonSprite looktype={c.lk} size={32} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{c.n}</span>
                <span className="flex shrink-0 gap-1">
                  {c.t.map((t) => (
                    <TypeChip key={t} type={t} />
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {exact && (
        <div className="tile flex items-center gap-3 px-3 py-2" aria-live="polite">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-raised">
            <PokemonSprite looktype={exact.lk} size={36} />
          </span>
          <p className="min-w-0 flex-1 truncate font-bold">{exact.n}</p>
          <span className="flex shrink-0 gap-1">
            {exact.t.map((t) => (
              <TypeChip key={t} type={t} />
            ))}
          </span>
        </div>
      )}
    </div>
  );
}

const KINDS = [
  {
    id: "alert" as const,
    icon: Bell,
    title: { pt: "Avisar nos canais", en: "Alert on channels", es: "Avisar en los canales" } as StrMsg,
    desc: {
      pt: "Manda uma mensagem nos canais configurados (Discord / Telegram) quando o preço bater o seu.",
      en: "Sends a message on the configured channels (Discord / Telegram) when the price hits yours.",
      es: "Envía un mensaje en los canales configurados (Discord / Telegram) cuando el precio llegue al tuyo.",
    } as StrMsg,
  },
  {
    id: "snipe" as const,
    icon: Crosshair,
    title: { pt: "Comprar sozinho", en: "Auto-buy", es: "Comprar solo" } as StrMsg,
    desc: { pt: "Compra por você quando o preço bater o seu.", en: "Buys for you when the price hits yours.", es: "Compra por ti cuando el precio llegue al tuyo." } as StrMsg,
  },
];

/** Criar/editar uma regra (alerta no Discord ou compra automática). */
export function RuleDialog({ kind: initialKind, rule, preset, onClose, onSaved }: { kind: "alert" | "snipe"; rule?: Rule; preset?: Partial<RuleSpec>; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const [kind, setKind] = useState<"alert" | "snipe">(initialKind);
  const [spec, setSpec] = useState<RuleSpec>(() => {
    const s = { ...emptySpec(preset), ...(rule?.spec ?? {}) };
    return { ...s, account_ids: ruleAccountIds(s) };
  });
  const [enabled, setEnabled] = useState(rule?.enabled ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const L = useItemLabel();
  const [itemText, setItemText] = useState(preset?.name ?? rule?.label ?? "");
  const ov = useAsync(() => marketApi.overview(), []);
  const creatures = useCreatures();
  // Pokémon: "um específico" (digita o nome) ou "qualquer um" (só pelo preço). Regra salva sem nome = qualquer.
  const [pokeAny, setPokeAny] = useState(() => !!rule && rule.spec.target === "pokemon" && !rule.spec.busca?.trim());
  const filtersActive = !!(spec.elemento || spec.iv_min || spec.nivel_min || spec.so_shiny || spec.so_p5);
  const [filtersOpen, setFiltersOpen] = useState(filtersActive);
  const ids = useAccountIds();
  const accs = useAccountsMap();
  const set = <K extends keyof RuleSpec>(k: K, v: RuleSpec[K]) => setSpec((s) => ({ ...s, [k]: v }));
  const items = ov.data?.items ?? [];
  const selected = items.find((i) => i.id === spec.item_id);
  const snipe = kind === "snipe";
  const unit = t(MOEDA_LABEL[spec.moeda]);
  const floor = spec.target === "item" ? floorOf(selected, spec.moeda) : null;

  const onText = (txt: string) => {
    setItemText(txt);
    const hit = items.find((i) => i.name.toLowerCase() === txt.trim().toLowerCase() || L(i.name, i.id).toLowerCase() === txt.trim().toLowerCase());
    setSpec((s) => ({ ...s, item_id: hit?.id ?? null, name: hit?.name ?? s.name }));
  };
  const pickItem = (i: MarketItem) => {
    setItemText(L(i.name, i.id));
    setSpec((s) => ({ ...s, item_id: i.id, name: i.name }));
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const chosen = snipe ? (spec.account_ids ?? []) : [];
      const body: RuleSpec = { ...spec, account_ids: chosen };
      if (rule) await marketApi.editRule(rule.id, kind, body, enabled);
      else await marketApi.addRule(kind, body, enabled);
      onSaved();
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  };

  const missing = [
    spec.target === "item" && !spec.item_id && t(m.faltaItem),
    spec.target === "pokemon" && !pokeAny && !spec.busca?.trim() && t(m.faltaPokemon),
    spec.max_price <= 0 && spec.below_avg_pct <= 0 && t(m.faltaPreco),
    snipe && !spec.account_ids?.length && t(m.faltaConta),
  ].filter(Boolean) as string[];

  return (
    <Modal title={rule ? t(m.editarRegra) : t(m.novaRegra)} onClose={onClose} wide>
      {!rule ? (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t(m.oQueFaz)}>
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={kind === k.id}
              onClick={() => setKind(k.id)}
              className={`flex min-h-[5.5rem] flex-col items-start gap-1 rounded-well border p-3 text-left transition-colors ${kind === k.id ? "border-brand bg-brand/10" : "border-transparent bg-tile hover:bg-raised"}`}
            >
              <span className={`flex items-center gap-1.5 text-sm font-semibold ${kind === k.id ? "text-brand" : ""}`}>
                <k.icon className="size-4 shrink-0" aria-hidden /> {t(k.title)}
              </span>
              <span className="text-xs leading-snug text-mute">{t(k.desc)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="flex items-center gap-1.5 text-sm text-mute">
          {snipe ? <Crosshair className="size-4 text-brand" aria-hidden /> : <Bell className="size-4 text-brand" aria-hidden />}
          {snipe ? t(m.regraCompra) : t(m.regraAviso)}
        </p>
      )}

      {snipe && (
        <Notice tone="warn">
          {t(m.gasta)}
          {!spec.budget_daily && t(m.semOrcamento)}
          {spec.moeda === "orb" && t(m.gemasReal)}
        </Notice>
      )}

      <Section title={t(m.oQueAcompanhar)}>
        <Seg
          label={t(m.tipoAnuncio)}
          value={spec.target}
          onChange={(v) => !rule && set("target", v)}
          options={[
            { id: "item", label: t(m.item) },
            { id: "pokemon", label: t(m.pokemon) },
          ]}
          className={`w-full sm:w-fit ${rule ? "pointer-events-none opacity-60" : ""}`}
        />
        {spec.target === "item" ? (
          <ItemPicker items={items} loading={ov.loading} text={itemText} onText={onText} selected={selected} moeda={spec.moeda} onPick={pickItem} />
        ) : (
          <div className="space-y-3">
            <Seg
              label={t(m.qualPokemon)}
              value={pokeAny ? "any" : "one"}
              onChange={(v) => {
                setPokeAny(v === "any");
                if (v === "any") set("busca", "");
              }}
              options={[
                { id: "one", label: t(m.umPokemon) },
                { id: "any", label: t(m.qualquerPokemon) },
              ]}
            />
            {pokeAny ? (
              <p className="tile px-3 py-2.5 text-sm text-mute">
                {t(m.valePara)}
              </p>
            ) : (
              <PokemonPicker creatures={creatures} value={spec.busca ?? ""} onChange={(v) => set("busca", v)} />
            )}
            <details open={filtersOpen} onToggle={(e) => setFiltersOpen(e.currentTarget.open)} className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-fg hover:text-brand [&::-webkit-details-marker]:hidden">
                <ChevronDown className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden /> {t(m.filtros)}{" "}
                <span className="font-normal text-mute">{filtersActive ? t(m.emUso) : t(m.opcional)}</span>
              </summary>
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <Labeled label={t(m.tipo)}>
                  <select className="field w-full" value={spec.elemento ?? ""} onChange={(e) => set("elemento", e.target.value)}>
                    {ELEMENTS.map((x) => (
                      <option key={x} value={x}>
                        {x || t(m.qualquer)}
                      </option>
                    ))}
                  </select>
                </Labeled>
                <div className="grid grid-cols-2 gap-3">
                  <Labeled label={t(m.ivMin)}>
                    <input className="field w-full" inputMode="numeric" value={spec.iv_min ?? ""} onChange={(e) => set("iv_min", clampOrNull(e.target.value, 0, 100))} />
                  </Labeled>
                  <Labeled label={t(m.nivelMin)}>
                    <input className="field w-full" inputMode="numeric" value={spec.nivel_min ?? ""} onChange={(e) => set("nivel_min", clampOrNull(e.target.value, 1, 1000))} />
                  </Labeled>
                </div>
                <div className="flex flex-wrap gap-x-5 sm:col-span-2">
                  <div className="flex min-h-11 items-center">
                    <Check2 checked={!!spec.so_shiny} onChange={(v) => set("so_shiny", v)}>
                      {t(m.soShiny)}
                    </Check2>
                  </div>
                  <div className="flex min-h-11 items-center">
                    <Check2 checked={!!spec.so_p5} onChange={(v) => set("so_p5", v)}>
                      {t(m.soP5)}
                    </Check2>
                  </div>
                </div>
              </div>
            </details>
          </div>
        )}
      </Section>

      <Section title={snipe ? t(m.ateQuanto) : t(m.avisarAte)}>
        <div className="space-y-1.5">
          <span className="label block">{t(m.moeda)}</span>
          <CurrencyToggle value={spec.moeda} onChange={(c) => set("moeda", c as Moeda)} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Labeled label={spec.target === "item" ? t(m.precoMax, { unit }) : t(m.precoMaxPoke, { unit })} hint={floor ? t(m.menorHint, { v: fmtInt(floor), unit }) : undefined}>
            <MoneyField value={spec.max_price} onChange={(n) => set("max_price", n)} placeholder={t(m.digitePreco)} />
          </Labeled>
          {spec.target === "item" && (
            <Labeled label={t(m.abaixoMedia)} hint={t(m.menorDosDois)}>
              <input className="field w-full" inputMode="decimal" value={spec.below_avg_pct || ""} onChange={(e) => set("below_avg_pct", Math.min(95, Math.max(0, Number(e.target.value) || 0)))} placeholder={t(m.ex20)} />
            </Labeled>
          )}
        </div>
        {floor ? (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t(m.atalhos)}>
            <span className="text-xs text-mute">{t(m.usar)}</span>
            {[
              { label: t(m.oMenor), f: 1 },
              { label: t(m.abaixo10), f: 0.9 },
              { label: t(m.abaixo20), f: 0.8 },
            ].map((o) => {
              const targetVal = Math.max(1, Math.floor(floor * o.f));
              const active = spec.max_price === targetVal;
              return (
                <button key={o.label} type="button" className="btn !min-h-10 !text-xs" data-active={active} aria-pressed={active} onClick={() => set("max_price", targetVal)}>
                  {o.label} <span className={active ? "tnum" : "tnum text-mute"}>({fmtInt(targetVal)})</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </Section>

      {snipe && (
        <Section title={t(m.quemCompra)}>
          <AccountPicker ids={ids} nicks={accs} value={spec.account_ids ?? []} onChange={(v) => set("account_ids", v)} />
          <Labeled
            label={t(m.orcamento, { unit })}
            hint={(spec.account_ids?.length ?? 0) > 1 ? t(m.orcCada) : t(m.orcMax)}
          >
            <MoneyField value={spec.budget_daily ?? 0} onChange={(n) => set("budget_daily", n)} placeholder={t(m.semLimite)} />
          </Labeled>
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-fg hover:text-brand [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden /> {t(m.maisOpcoes)}
            </summary>
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
              <Labeled label={t(m.maxUnidades)} hint={t(m.maxUnidadesHint)}>
                <input className="field w-full" inputMode="numeric" value={spec.qty_max || ""} onChange={(e) => set("qty_max", digits(e.target.value))} />
              </Labeled>
              <Labeled label={t(m.conferir)} hint={t(m.de5a600)}>
                <input className="field w-full" inputMode="numeric" value={spec.poll_s ?? 10} onChange={(e) => set("poll_s", Math.min(600, Math.max(5, Number(e.target.value) || 10)))} />
              </Labeled>
            </div>
          </details>
        </Section>
      )}

      <div className="space-y-3 border-t border-line pt-3.5">
        <div className="flex min-h-11 items-center">
          <Check2 checked={enabled} onChange={setEnabled}>
            {t(m.regraLigada)}
          </Check2>
        </div>
        {missing.length > 0 && (
          <p className="text-xs text-mute" aria-live="polite">
            {t(m.falta, { v: joinList(missing, t(m.conjE)) })}
          </p>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" className="btn !min-h-11 flex-1 sm:flex-none sm:!px-6" onClick={onClose} disabled={busy}>
            {t(m.cancelar)}
          </button>
          <button type="button" className="btn !min-h-11 flex-1 sm:flex-none sm:!px-6" data-active="true" onClick={save} disabled={busy || missing.length > 0}>
            {busy ? t(m.salvando) : t(m.salvarRegra)}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Quais contas compram. Marcar várias faz todas tentarem o mesmo anúncio ao mesmo tempo (mais chances no sorteio do servidor). */
function AccountPicker({ ids, nicks, value, onChange }: { ids: string[]; nicks: Record<string, { nick?: string } | undefined>; value: number[]; onChange: (v: number[]) => void }) {
  const all = ids.map((id) => Number(id.replace(/\D/g, "")));
  const allOn = all.length > 0 && all.every((n) => value.includes(n));
  const toggle = (n: number) => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n]);
  const t = useT();
  return (
    <fieldset className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <legend className="sr-only">{t(m.contasCompram)}</legend>
        <p className="text-xs text-mute">{t(m.marqueContas)}</p>
        {all.length > 1 && (
          <button type="button" className="min-h-11 shrink-0 rounded px-2 text-xs font-semibold text-brand hover:underline" onClick={() => onChange(allOn ? [] : all)}>
            {allOn ? t(m.limpar) : t(m.marcarTodas)}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ids.map((id, i) => {
          const n = all[i];
          const on = value.includes(n);
          return (
            <button key={id} type="button" className="btn !min-h-11 justify-start gap-1.5" data-active={on} aria-pressed={on} onClick={() => toggle(n)}>
              <Check className={`size-4 shrink-0 ${on ? "" : "opacity-0"}`} aria-hidden />
              <span className="truncate">{nicks[id]?.nick ?? id}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-mute">
        {value.length > 1 ? t(m.asContas, { n: value.length }) : t(m.marqueMais)}
      </p>
    </fieldset>
  );
}

/** Interruptor de ligar/desligar a regra (com o estado escrito ao lado, para não depender só da cor). */
function RuleSwitch({ on, busy, label, onToggle }: { on: boolean; busy: boolean; label: string; onToggle: () => void }) {
  const t = useT();
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={t(m.regraLabel, { v: label })} disabled={busy} onClick={onToggle} className="flex min-h-11 shrink-0 items-center gap-2 pl-2 disabled:opacity-60">
      <span className={`text-xs font-bold ${on ? "text-success" : "text-mute"}`}>{on ? t(m.ligada) : t(m.desligada)}</span>
      <span className={`relative h-6 w-11 rounded-full transition-colors motion-reduce:transition-none ${on ? "bg-success/25" : "bg-raised"}`}>
        <span className={`absolute left-0.5 top-0.5 size-[18px] rounded-full transition-transform motion-reduce:transition-none ${on ? "translate-x-5 bg-success" : "bg-mute"}`} />
      </span>
    </button>
  );
}

function RuleRow({ r, onEdit, onChanged, buyers }: { r: Rule; onEdit: () => void; onChanged: () => void; buyers: string[] }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const s = r.spec;
  const snipe = r.kind === "snipe";
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      onChanged();
    } finally {
      setBusy(false);
    }
  };
  const moeda = s.moeda === "orb" ? "Gemas" : "Gold";
  // O orçamento diário vale por conta: o teto total é ele vezes o número de contas da regra.
  const perAccount = s.budget_daily ?? 0;
  const budget = perAccount * Math.max(1, buyers.length);
  const pct = budget > 0 ? Math.min(100, (r.spentToday / budget) * 100) : 0;
  const full = budget > 0 && r.spentToday >= budget;
  return (
    <li className={`card min-w-0 space-y-3 p-4 transition-opacity ${r.enabled ? "" : "opacity-60"}`}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tile text-mute">{snipe ? <Crosshair className="size-5" aria-hidden /> : <Bell className="size-5" aria-hidden />}</span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 break-words text-base font-semibold leading-tight">{r.label}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-mute">
            <span>{snipe ? t(m.compraAte) : t(m.avisaAte)}</span>
            {s.max_price > 0 ? (
              <span className={`tnum inline-flex items-center gap-1 text-sm font-semibold ${MONEY_TEXT[moeda]}`}>
                <Coin kind={s.moeda === "orb" ? "gem" : "gold"} size={14} />
                {fmtInt(s.max_price)}
              </span>
            ) : null}
            {s.below_avg_pct > 0 && <span>{s.max_price > 0 ? t(m.ou) : ""}{t(m.pctAbaixo, { n: s.below_avg_pct })}</span>}
          </p>
        </div>
        <RuleSwitch on={r.enabled} busy={busy} label={r.label} onToggle={() => act(() => marketApi.toggleRule(r.id))} />
      </div>

      {snipe && (
        <div className="flex flex-wrap items-center gap-1.5">
          {buyers.length ? (
            buyers.map((n) => (
              <span key={n} className="rounded-full bg-tile px-2 py-0.5 text-xs font-medium">
                {n}
              </span>
            ))
          ) : (
            <span className="text-xs text-danger">{t(m.nenhumaConta)}</span>
          )}
        </div>
      )}

      {snipe && (
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="text-mute">{budget > 0 ? t(m.gastoHoje) : t(m.gastoSemLimite)}</span>
            <span className="tnum whitespace-nowrap font-semibold">
              {fmtInt(r.spentToday)}
              {budget > 0 && <span className="font-normal text-mute"> / {fmtInt(budget)}</span>}
            </span>
          </div>
          {budget > 0 && (
            <div className="h-1.5 overflow-hidden rounded-full bg-tile" role="progressbar" aria-label={t(m.gastoDeHoje)} aria-valuemin={0} aria-valuemax={budget} aria-valuenow={Math.min(r.spentToday, budget)}>
              <div className={`h-full rounded-full ${full ? "bg-success" : "bg-info"}`} style={{ width: `${pct}%` }} />
            </div>
          )}
          {budget > 0 && buyers.length > 1 && <p className="text-[11px] text-mute">{t(m.orcPorConta, { n: fmtInt(perAccount) })}</p>}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
        <span className="min-w-0 truncate text-[11px] text-mute">{r.lastFire ? t(m.ultimaVez, { v: fmtWhen(r.lastFire) }) : t(m.naoDisparou)}</span>
        <div className="flex shrink-0 gap-1.5">
          <button className="btn !min-h-11 !text-xs" onClick={onEdit} aria-label={t(m.editarRegraNm, { v: r.label })}>
            <Pencil className="size-4" aria-hidden /> {t(m.editar)}
          </button>
          <button className="btn !min-h-11 !text-xs" onClick={() => setConfirm(true)} aria-label={t(m.excluirRegraNm, { v: r.label })}>
            <Trash2 className="size-4" aria-hidden /> {t(m.excluir)}
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        title={t(m.excluirTitle)}
        message={t(m.excluirMsg, { v: r.label })}
        confirmLabel={t(m.excluir)}
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          void act(() => marketApi.deleteRule(r.id));
        }}
      />
    </li>
  );
}

const STATUS: Record<string, { label: StrMsg; text: string; bar: string }> = {
  comprado: { label: { pt: "Comprou", en: "Bought", es: "Compró" }, text: "text-success", bar: "bg-success" },
  perdeu_sorteio: { label: { pt: "Perdeu o sorteio", en: "Lost the draw", es: "Perdió el sorteo" }, text: "text-warning", bar: "bg-warning" },
  indisponivel: { label: { pt: "Já vendido", en: "Already sold", es: "Ya vendido" }, text: "text-mute", bar: "bg-mute/60" },
  recusado: { label: { pt: "Recusado", en: "Refused", es: "Rechazado" }, text: "text-danger", bar: "bg-danger" },
  erro: { label: { pt: "Erro", en: "Error", es: "Error" }, text: "text-danger", bar: "bg-danger" },
  timeout: { label: { pt: "Sem resposta", en: "No response", es: "Sin respuesta" }, text: "text-danger", bar: "bg-danger" },
  vendido: { label: { pt: "Vendido", en: "Sold", es: "Vendido" }, text: "text-mute", bar: "bg-mute/60" },
  sniper: { label: { pt: "Sniper", en: "Sniper", es: "Sniper" }, text: "text-mute", bar: "bg-mute/60" },
};
const STATUS_FALLBACK = { text: "text-mute", bar: "bg-mute/60" };
const LOG_SHOWN = 10; // linhas visíveis antes de precisar rolar
const LOG_ROW_REM = 3.75;

interface LogGroup {
  key: number;
  status: string;
  ts: number;
  names: string[];
  qty: number | null;
  item: string;
  price: number | null;
  moeda: "Gold" | "Gemas";
  detail: string | null;
}

/** "2× Cocoon Stone a 5796 Gold (#123) — detalhe" -> partes, para mostrar item e preço sem o ruído do texto cru. */
function parseText(text: string) {
  const listing = text.match(/#(\d+)/)?.[1];
  const m = text.match(/^(?:(\d+)× )?(.+?) a (\d+) (Gold|Gemas)(?: \(#\d+\))?(?: — (.*))?$/);
  if (!m) return { qty: null, item: text, price: null, moeda: "Gold" as const, detail: null, listing };
  return { qty: m[1] ? Number(m[1]) : null, item: m[2], price: Number(m[3]), moeda: m[4] as "Gold" | "Gemas", detail: m[5] ?? null, listing };
}

/** Contas com o mesmo resultado no mesmo anúncio viram uma linha só (ex.: 4 contas perderam o sorteio). */
function groupLog(rows: LogRow[], nickOf: (id: number | null) => string | undefined): LogGroup[] {
  const out: LogGroup[] = [];
  const byKey = new Map<string, LogGroup>();
  for (const l of rows) {
    const p = parseText(l.text);
    const who = nickOf(l.accountId);
    const k = p.listing ? `${l.status}|${p.listing}` : null;
    const g = k ? byKey.get(k) : undefined;
    if (g) {
      if (who && !g.names.includes(who)) g.names.push(who);
      g.qty = null; // a quantidade difere por conta: some da linha agrupada
      continue;
    }
    const ng: LogGroup = { key: l.id, status: l.status, ts: l.ts, names: who ? [who] : [], qty: p.qty, item: p.item, price: p.price, moeda: p.moeda, detail: p.detail };
    out.push(ng);
    if (k) byKey.set(k, ng);
  }
  return out;
}

const MONEY_TEXT = { Gold: "text-coin", Gemas: "text-fg" } as const;

function BuyLog({ rows, nickOf }: { rows: LogRow[]; nickOf: (id: number | null) => string | undefined }) {
  const t = useT();
  const groups = useMemo(() => groupLog(rows, nickOf), [rows, nickOf]);
  if (groups.length === 0) return <p className="card p-4 text-center text-sm text-mute">{t(m.nadaAinda)}</p>;
  return (
    <div className="card overflow-hidden">
      {/* ~10 linhas visíveis; o resto rola (com o dedo no celular). */}
      <ul className="buylog divide-y divide-line overflow-y-auto overscroll-contain" style={{ maxHeight: `${LOG_SHOWN * LOG_ROW_REM}rem`, WebkitOverflowScrolling: "touch" }} tabIndex={0} aria-label={t(m.ultimasCompras)}>
        {groups.map((g) => {
          const st = STATUS[g.status];
          const color = st ?? STATUS_FALLBACK;
          const who = g.names.join(", ");
          return (
            <li key={g.key} className="flex items-stretch gap-3 px-3 py-2 sm:px-4" style={{ minHeight: `${LOG_ROW_REM}rem` }}>
              <span className={`size-2 shrink-0 self-center rounded-full ${color.bar}`} aria-hidden />
              {/* Espaço curto (celular, janela estreita): 2 linhas. Espaço largo: tudo numa linha, em colunas (veja .lg-* em index.css). */}
              <div className="lg-row">
                <p className="lg-item truncate text-[15px] font-semibold leading-tight">
                  {g.qty ? <span className="mr-1 text-mute">{g.qty}×</span> : null}
                  {g.item}
                </p>
                {g.price != null && (
                  <p className={`lg-price tnum flex items-center justify-end gap-1.5 text-[15px] font-semibold leading-none ${MONEY_TEXT[g.moeda]}`}>
                    <Coin kind={g.moeda === "Gemas" ? "gem" : "gold"} size={16} />
                    {fmtInt(g.price)}
                  </p>
                )}
                <div className="lg-meta text-xs text-mute">
                  <b className={`lg-status text-[13px] font-medium ${color.text}`}>{st ? t(st.label) : g.status.replace(/_/g, " ")}</b>
                  <span className="lg-compact">
                    {who && <> · {who}</>}
                    {g.detail && <> · {g.detail}</>}
                  </span>
                  <span className="lg-chips">
                    {g.names.map((n) => (
                      <span key={n} className="rounded-full bg-tile px-2 py-0.5 text-xs font-medium text-fg">
                        {n}
                      </span>
                    ))}
                    {g.detail && <span className="text-xs text-mute">{g.detail}</span>}
                  </span>
                </div>
                <span className="lg-time tnum text-[11px] leading-none text-mute">{fmtWhen(g.ts * 1000)}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function RulesTab() {
  const t = useT();
  const rules = useAsync(() => marketApi.rules(), [], { every: 15000 });
  const log = useAsync(() => marketApi.log(), [], { every: 15000 });
  const accs = useAccountsMap();
  const [dlg, setDlg] = useState<{ kind: "alert" | "snipe"; rule?: Rule } | null>(null);
  const [switching, setSwitching] = useState(false);
  const [confirmOn, setConfirmOn] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const reload = () => {
    void rules.reload();
    void log.reload();
  };
  const setSniper = async (on: boolean) => {
    setSwitching(true);
    setErr(null);
    try {
      await marketApi.setSniper(on);
      reload();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setSwitching(false);
    }
  };
  const nickOf = useCallback((id: number | null) => (id ? (accs[`acc${id}`]?.nick ?? t(m.contaN, { n: id })) : undefined), [accs, t]);
  const buyersOf = (r: Rule) => ruleAccountIds(r.spec).map((id) => nickOf(id) as string);

  if (rules.loading && !rules.data) return <Loading />;
  if (rules.error && !rules.data) return <ErrorBox error={rules.error} onRetry={rules.reload} />;
  const list = rules.data?.rules ?? [];
  const on = rules.data?.sniperEnabled ?? false;
  const buying = list.filter((r) => r.kind === "snipe" && r.enabled).length;

  return (
    <div className="space-y-4 sm:space-y-5">
      <section className="card flex items-center justify-between gap-3 p-4 sm:p-5" aria-labelledby="sniper-title">
        <div className="min-w-0">
          <h2 id="sniper-title" className="section-title flex items-center gap-2">
            <Crosshair className="size-5 shrink-0 text-brand" aria-hidden /> {t(m.compraAuto)}
          </h2>
          <p className="mt-0.5 text-sm text-mute">
            {on ? (
              <>
                <b className="text-success">{t(m.ligada)}</b> · {buying === 0 ? t(m.nenhumaRegraAtiva) : t(m.regrasComprando, { n: buying })}
              </>
            ) : (
              <>
                <b>{t(m.desligada)}</b> · {t(m.nadaSozinho)}
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={t(m.compraAuto)}
          disabled={switching}
          onClick={() => (on ? void setSniper(false) : setConfirmOn(true))}
          className="flex min-h-11 shrink-0 items-center gap-2 pl-2 disabled:opacity-60"
        >
          <span className={`text-xs font-bold ${on ? "text-success" : "text-mute"}`}>{on ? t(m.ligada) : t(m.desligada)}</span>
          <span className={`relative h-6 w-11 rounded-full transition-colors motion-reduce:transition-none ${on ? "bg-success/25" : "bg-raised"}`}>
            <span className={`absolute left-0.5 top-0.5 size-[18px] rounded-full transition-transform motion-reduce:transition-none ${on ? "translate-x-5 bg-success" : "bg-mute"}`} />
          </span>
        </button>
      </section>
      {err && <Notice tone="error">{err}</Notice>}

      <section className="space-y-2" aria-labelledby="rules-title">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 id="rules-title" className="section-title">
            {t(m.regras)}
          </h2>
          <button className="btn !min-h-11" data-active="true" onClick={() => setDlg({ kind: "alert" })}>
            <Plus className="size-4" aria-hidden /> {t(m.novaRegra)}
          </button>
        </div>
        {list.length === 0 ? (
          <p className="card p-6 text-center text-sm text-mute">
            {t(m.nenhumaRegra)}
          </p>
        ) : (
          <ul className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
            {list.map((r) => (
              <RuleRow key={r.id} r={r} buyers={buyersOf(r)} onEdit={() => setDlg({ kind: r.kind, rule: r })} onChanged={reload} />
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2" aria-labelledby="log-title">
        <h2 id="log-title" className="section-title px-1">
          {t(m.ultimasCompras)}
        </h2>
        <BuyLog rows={log.data?.log ?? []} nickOf={nickOf} />
      </section>

      <AnimatePresence>
        {dlg && (
          <RuleDialog
            kind={dlg.kind}
            rule={dlg.rule}
            onClose={() => setDlg(null)}
            onSaved={() => {
              setDlg(null);
              reload();
            }}
          />
        )}
      </AnimatePresence>
      <ConfirmDialog
        open={confirmOn}
        danger={false}
        title={t(m.ligarTitle)}
        message={t(m.ligarMsg)}
        confirmLabel={t(m.ligar)}
        onCancel={() => setConfirmOn(false)}
        onConfirm={() => {
          setConfirmOn(false);
          void setSniper(true);
        }}
      />
    </div>
  );
}
