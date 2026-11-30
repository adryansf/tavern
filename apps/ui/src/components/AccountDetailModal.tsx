import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Bot,
  CalendarClock,
  ExternalLink,
  HeartPulse,
  Package,
  Pause,
  Play,
  Sparkles,
  Sword,
  Swords,
  Target,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ControlPanel, ModeBadge } from "@/components/AccountControl";
import { FeaturesTab } from "@/components/FeaturesTab";
import { EquipPicker } from "@/components/EquipPopover";
import { TeamManager } from "@/components/TeamManager";
import { PokemonSprite, ShinyMark } from "@/components/Sprites";
import { StatusPill } from "@/components/StatusPill";
import { actions, useHuntCatalog, type AutomationPatch, type Hunt } from "@/lib/actions";
import { HUNT_PRIORITIES, HUNT_REGIONS, huntModeOf, type HuntMode } from "@/lib/automation";
import { computeBestHuntSlug, type HuntOrder } from "@/lib/huntAdvisor";
import { usePokemons } from "@/lib/api";
import { connectPhase } from "@/lib/connecting";
import { goToTab } from "@/lib/nav";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { accountNumber, useSheet } from "@/lib/sheet";
import { serverNow, useAccount } from "@/lib/telemetry";
import type { AccountAutomation } from "@/lib/types";
import { usePauseToggle } from "@/lib/usePauseToggle";
import { fmtDec, fmtShort } from "@/lib/utils";
import { msgs, useT, type StrMsg } from "@/lib/i18n";
import { useEscape } from "@/lib/escape";
import { useScrollLock } from "@/lib/scrollLock";

const M = msgs({
  tabGeral: { pt: "Visão geral", en: "Overview", es: "Resumen" },
  tabGeralCurto: { pt: "Geral", en: "Overview", es: "General" },
  tabEquipe: { pt: "Equipe & Pokémon", en: "Team & Pokémon", es: "Equipo y Pokémon" },
  tabEquipeCurto: { pt: "Equipe", en: "Team", es: "Equipo" },
  tabAutomacao: { pt: "Automação", en: "Automation", es: "Automatización" },
  tabRotinas: { pt: "Rotinas", en: "Routines", es: "Rutinas" },
  modoManual: { pt: "Manual", en: "Manual", es: "Manual" },
  modoManualHint: {
    pt: "Fica na hunt atual. Troque pelo Mapa ou Em massa (a troca manual fixa a hunt).",
    en: "Stays in the current hunt. Change it from the Map or Bulk actions (a manual change pins the hunt).",
    es: "Se queda en la hunt actual. Cámbiala desde el Mapa o Acciones en masa (el cambio manual fija la hunt).",
  },
  modoFixa: { pt: "Fixa", en: "Fixed", es: "Fija" },
  modoFixaHint: { pt: "Sempre volta para a hunt escolhida.", en: "Always returns to the chosen hunt.", es: "Siempre vuelve a la hunt elegida." },
  modoAuto: { pt: "Automática", en: "Automatic", es: "Automática" },
  modoAutoHint: {
    pt: "Vai para a melhor hunt do simulador do Mapa e acompanha o nível do Pokémon.",
    en: "Goes to the best hunt from the Map simulator and keeps up with the Pokémon's level.",
    es: "Va a la mejor hunt del simulador del Mapa y sigue el nivel del Pokémon.",
  },
  erroModo: { pt: "Erro ao trocar o modo de hunt", en: "Couldn't change the hunt mode", es: "Error al cambiar el modo de hunt" },
  autoLigadaCom: {
    pt: "Hunt automática ligada: melhor hunt agora é {nome}.",
    en: "Automatic hunt on: best hunt now is {nome}.",
    es: "Hunt automática activada: la mejor hunt ahora es {nome}.",
  },
  autoLigada: { pt: "Hunt automática ligada.", en: "Automatic hunt on.", es: "Hunt automática activada." },
  erroAuto: { pt: "Erro ao ligar a hunt automática", en: "Couldn't turn on automatic hunt", es: "Error al activar la hunt automática" },
  modoManualOk: {
    pt: "Modo manual: a conta fica onde está até você trocar pelo Mapa.",
    en: "Manual mode: the account stays where it is until you change it from the Map.",
    es: "Modo manual: la cuenta se queda donde está hasta que la cambies desde el Mapa.",
  },
  huntFixaOk: { pt: "Hunt fixa: {nome}.", en: "Fixed hunt: {nome}.", es: "Hunt fija: {nome}." },
  modoAria: { pt: "Modo de hunt", en: "Hunt mode", es: "Modo de hunt" },
  huntFixa: { pt: "Hunt fixa", en: "Fixed hunt", es: "Hunt fija" },
  escolhaHunt: { pt: "— Escolha a hunt —", en: "— Choose a hunt —", es: "— Elige la hunt —" },
  huntOpcao: { pt: "{nome} (Nv. {nivel} · {regiao})", en: "{nome} (Lv. {nivel} · {regiao})", es: "{nome} (Nv. {nivel} · {regiao})" },
  prioridade: { pt: "Prioridade", en: "Priority", es: "Prioridad" },
  regiao: { pt: "Região", en: "Region", es: "Región" },
  melhorAgora: {
    pt: (v: { nome: string }) => <>Melhor hunt agora: <b className="text-fg">{v.nome}</b></>,
    en: (v: { nome: string }) => <>Best hunt now: <b className="text-fg">{v.nome}</b></>,
    es: (v: { nome: string }) => <>Mejor hunt ahora: <b className="text-fg">{v.nome}</b></>,
  },
  carregandoPokes: { pt: "Carregando Pokémon da conta…", en: "Loading the account's Pokémon…", es: "Cargando los Pokémon de la cuenta…" },
  nenhumPoke: { pt: "Nenhum outro Pokémon encontrado.", en: "No other Pokémon found.", es: "No se encontró ningún otro Pokémon." },
  nv: { pt: "Nv.", en: "Lv.", es: "Nv." },
  nota: { pt: " · Nota {n}", en: " · Grade {n}", es: " · Nota {n}" },
  erroAutomacao: { pt: "Erro ao atualizar automação", en: "Couldn't update automation", es: "Error al actualizar la automatización" },
  centroOk: { pt: "Comando para ir ao Centro Pokémon enviado.", en: "Command to go to the Pokémon Center sent.", es: "Comando para ir al Centro Pokémon enviado." },
  centroErro: { pt: "Não foi possível ir ao Centro", en: "Couldn't go to the Center", es: "No se pudo ir al Centro" },
  dialogAria: { pt: "Detalhes da conta {nick}", en: "Account details for {nick}", es: "Detalles de la cuenta {nick}" },
  fichaAtivo: { pt: "Abrir ficha completa do Pokémon ativo", en: "Open the active Pokémon's full details", es: "Abrir la ficha completa del Pokémon activo" },
  treinadorNv: { pt: "Treinador Nv. {n}", en: "Trainer Lv. {n}", es: "Entrenador Nv. {n}" },
  batalha: { pt: "Batalha", en: "Battle", es: "Batalla" },
  centro: { pt: "Centro", en: "Center", es: "Centro" },
  travaCombate: { pt: "Aguarde a trava de combate ({n}s)", en: "Wait for battle lock ({n}s)", es: "Espera el bloqueo de combate ({n}s)" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  semAtivo: { pt: "Sem Pokémon ativo", en: "No active Pokémon", es: "Sin Pokémon activo" },
  verFicha: { pt: "Ver ficha completa", en: "View full details", es: "Ver ficha completa" },
  conexao: { pt: "Conexão", en: "Connection", es: "Conexión" },
  modo: { pt: "Modo:", en: "Mode:", es: "Modo:" },
  navegador: { pt: "Navegador", en: "Browser", es: "Navegador" },
  direto: { pt: "Direto", en: "Direct", es: "Directo" },
  ultimoAviso: { pt: "Último aviso: {r}", en: "Last warning: {r}", es: "Último aviso: {r}" },
  semAvisos: { pt: "Sem avisos recentes.", en: "No recent warnings.", es: "Sin avisos recientes." },
  sessao: { pt: "Sessão", en: "Session", es: "Sesión" },
  tempoSessao: { pt: "Tempo de sessão:", en: "Session time:", es: "Tiempo de sesión:" },
  capturasSessao: {
    pt: (v: { ok: number; fail: number }) => <>Capturas na sessão: <b className="tnum text-success">{v.ok}</b> ·{" "}<b className="tnum text-danger">{v.fail}</b> falhas</>,
    en: (v: { ok: number; fail: number }) => <>Catches this session: <b className="tnum text-success">{v.ok}</b> ·{" "}<b className="tnum text-danger">{v.fail}</b> failed</>,
    es: (v: { ok: number; fail: number }) => <>Capturas en la sesión: <b className="tnum text-success">{v.ok}</b> ·{" "}<b className="tnum text-danger">{v.fail}</b> fallos</>,
  },
  boostsAtivos: { pt: "Boosts ativos", en: "Active boosts", es: "Boosts activos" },
  restam: { pt: "Restam {left}", en: "{left} left", es: "Quedan {left}" },
  invConta: { pt: "Inventário desta conta", en: "This account's inventory", es: "Inventario de esta cuenta" },
  capConta: { pt: "Capturas desta conta", en: "This account's catches", es: "Capturas de esta cuenta" },
  melhoresPokes: { pt: "Melhores Pokémon da conta", en: "Account's best Pokémon", es: "Mejores Pokémon de la cuenta" },
  porPoder: { pt: "(por poder)", en: "(by power)", es: "(por poder)" },
  tudoNaHora: {
    pt: <>Tudo aqui vale <b className="text-fg">na hora</b>, sem desconectar a conta: os botões ao clicar e os números ao sair do campo (ou Enter).</>,
    en: <>Everything here applies <b className="text-fg">right away</b>, without disconnecting the account: buttons on click and numbers when you leave the field (or press Enter).</>,
    es: <>Todo aquí se aplica <b className="text-fg">al instante</b>, sin desconectar la cuenta: los botones al hacer clic y los números al salir del campo (o Enter).</>,
  },
  grpHunt: { pt: "Hunt", en: "Hunt", es: "Hunt" },
  grpCombate: { pt: "Combate", en: "Combat", es: "Combate" },
  curaJogo: { pt: "Cura automática no jogo (≤ {pct}% HP)", en: "In-game auto heal (≤ {pct}% HP)", es: "Curación automática en el juego (≤ {pct}% HP)" },
  curaJogoDesc: {
    pt: "Usa a poção escolhida acima quando o HP do Pokémon cair abaixo do limite.",
    en: "Uses the potion chosen above when the Pokémon's HP drops below the limit.",
    es: "Usa la poción elegida arriba cuando el HP del Pokémon baja del límite.",
  },
  precisaOnline: { pt: "Precisa da conta online.", en: "Requires the account to be online.", es: "Necesita la cuenta en línea." },
  reviveLabel: { pt: "Usar Revive ao desmaiar (jogo)", en: "Use Revive when fainted (game)", es: "Usar Revive al desmayarse (juego)" },
  reviveDesc: {
    pt: "Usa {nome} automaticamente quando o Pokémon desmaiar.",
    en: "Uses {nome} automatically when the Pokémon faints.",
    es: "Usa {nome} automáticamente cuando el Pokémon se desmaya.",
  },
  fallback: { pt: "Fallback de poção", en: "Potion fallback", es: "Poción de respaldo" },
  fallbackDesc: {
    pt: "Se a poção equipada zerar, troca para a próxima poção da mochila.",
    en: "If the equipped potion runs out, switches to the next potion in the bag.",
    es: "Si la poción equipada se agota, cambia a la siguiente poción de la mochila.",
  },
  autoCentro: { pt: "Auto-Centro de emergência (≤ {pct}% HP)", en: "Emergency Auto-Center (≤ {pct}% HP)", es: "Auto-Centro de emergencia (≤ {pct}% HP)" },
  autoCentroDesc: {
    pt: "Vai ao Centro Pokémon se ficar sem poções e o HP cair demais.",
    en: "Goes to the Pokémon Center if it runs out of potions and HP drops too low.",
    es: "Va al Centro Pokémon si se queda sin pociones y el HP baja demasiado.",
  },
  grpLoja: { pt: "Loja / reposição", en: "Shop / restock", es: "Tienda / reposición" },
  pisoGold: { pt: "Não compra com menos de {n} Gold (Avançado).", en: "Won't buy with less than {n} Gold (Advanced).", es: "No compra con menos de {n} de Oro (Avanzado)." },
  semPiso: { pt: "Sem piso de Gold (Avançado).", en: "No Gold floor (Advanced).", es: "Sin mínimo de Oro (Avanzado)." },
  reporPocoes: { pt: "Repor poções", en: "Restock potions", es: "Reponer pociones" },
  compraDesc: {
    pt: "Compra {qtd} un. de {nome} quando o estoque ficar abaixo de {min}.",
    en: "Buys {qtd} {nome} when stock drops below {min}.",
    es: "Compra {qtd} u. de {nome} cuando el stock baje de {min}.",
  },
  itensUsados: { pt: "Itens usados e repostos", en: "Items used and restocked", es: "Objetos usados y repuestos" },
  itensUsadosDesc: {
    pt: "Toque para trocar. A cura, o revive e a captura usam estes itens, e a reposição compra mais deles.",
    en: "Tap to change. Healing, revive and catching use these items, and restocking buys more of them.",
    es: "Toca para cambiar. La curación, el revive y la captura usan estos objetos, y la reposición compra más.",
  },
  pocaoEq: { pt: "Poção", en: "Potion", es: "Poción" },
  bolaEq: { pt: "Pokébola", en: "Poké Ball", es: "Poké Ball" },
  reviveEq: { pt: "Revive", en: "Revive", es: "Revive" },
  aPocao: { pt: "a poção equipada", en: "the equipped potion", es: "la poción equipada" },
  aBola: { pt: "a bola equipada", en: "the equipped ball", es: "la ball equipada" },
  reporAbaixo: { pt: "Repor abaixo de", en: "Restock below", es: "Reponer por debajo de" },
  comprarQtd: { pt: "Comprar (qtd)", en: "Buy (qty)", es: "Comprar (cant.)" },
  reporBolas: { pt: "Repor Pokébolas", en: "Restock Poké Balls", es: "Reponer Poké Balls" },
  reporRevive: { pt: "Repor Revive", en: "Restock Revive", es: "Reponer Revive" },
  grpOutros: { pt: "Outros", en: "Other", es: "Otros" },
  capturaAuto: { pt: "Captura automática", en: "Auto catch", es: "Captura automática" },
  capturaDesc: {
    pt: "Lança Pokébolas nos selvagens derrotados (não precisa de VIP).",
    en: "Throws Poké Balls at defeated wild Pokémon (no VIP needed).",
    es: "Lanza Poké Balls a los salvajes derrotados (no necesita VIP).",
  },
  passe: { pt: "Resgatar Passe de Batalha", en: "Claim Battle Pass", es: "Reclamar Pase de Batalla" },
  passeDesc: {
    pt: "Resgata os prêmios diários do Passe assim que virar o dia.",
    en: "Claims the Pass daily rewards as soon as the day turns.",
    es: "Reclama los premios diarios del Pase en cuanto cambia el día.",
  },
  pvp: { pt: "PVP Ranqueado automático", en: "Automatic ranked PvP", es: "PvP clasificatorio automático" },
  pvpDesc: { pt: "Entra sozinho na fila do PVP ranqueado.", en: "Joins the ranked PvP queue on its own.", es: "Entra solo en la cola de PvP clasificatorio." },
  avancado: { pt: "Avançado", en: "Advanced", es: "Avanzado" },
  curaAbaixo: { pt: "Curar abaixo de", en: "Heal below", es: "Curar por debajo de" },
  curaSoOnline: { pt: "Cura no jogo (só online)", en: "In-game heal (online only)", es: "Curación en el juego (solo en línea)" },
  curaAgora: { pt: "Cura automática agora em {n}% de HP.", en: "Auto heal now at {n}% HP.", es: "Curación automática ahora en {n}% de HP." },
  centroAbaixo: { pt: "Centro abaixo de", en: "Center below", es: "Centro por debajo de" },
  reservaGold: { pt: "Reserva mínima de Gold", en: "Minimum Gold reserve", es: "Reserva mínima de Oro" },
  avancadoNota: {
    pt: <>Reserva de Gold: 0 = sem piso; abaixo dela o bot não compra nada.</>,
    en: <>Gold reserve: 0 = no floor; below it the bot buys nothing.</>,
    es: <>Reserva de Oro: 0 = sin mínimo; por debajo de ella el bot no compra nada.</>,
  },
  voltar: { pt: "Voltar automático à hunt (jogo)", en: "Auto return to hunt (game)", es: "Volver automáticamente a la hunt (juego)" },
  voltarDesc: {
    pt: "Opção do servidor: depois de desmaiar e curar no Centro, volta para a hunt. O Pausar desliga e o Retomar religa sozinho, então normalmente não precisa mexer aqui.",
    en: "Server option: after fainting and healing at the Center, goes back to the hunt. Pause turns it off and Resume turns it back on by itself, so you usually don't need to touch this.",
    es: "Opción del servidor: después de desmayarse y curarse en el Centro, vuelve a la hunt. Pausar la desactiva y Reanudar la vuelve a activar sola, así que normalmente no necesitas tocarla aquí.",
  },
  indisponivel: { pt: "Dados de automação indisponíveis.", en: "Automation data unavailable.", es: "Datos de automatización no disponibles." },
});

const EASE = [0.22, 1, 0.36, 1] as const;

export type DetailTab = "geral" | "equipe" | "automacao" | "rotinas";

// Inventário e Capturas da conta ficam nas abas globais (filtradas pela conta): veja os atalhos da Visão Geral.
const TABS: { id: DetailTab; label: StrMsg; shortLabel: StrMsg; Icon: typeof Activity }[] = [
  { id: "geral", label: M.tabGeral, shortLabel: M.tabGeralCurto, Icon: Activity },
  { id: "equipe", label: M.tabEquipe, shortLabel: M.tabEquipeCurto, Icon: Swords },
  { id: "automacao", label: M.tabAutomacao, shortLabel: M.tabAutomacao, Icon: Bot },
  { id: "rotinas", label: M.tabRotinas, shortLabel: M.tabRotinas, Icon: CalendarClock },
];

function BoostIcon({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <span aria-hidden>⚡</span>;
  return (
    <img
      src={src}
      alt=""
      width={20}
      height={20}
      onError={() => setFailed(true)}
      className="size-5 object-contain [image-rendering:pixelated]"
    />
  );
}

function hpColor(pct: number) {
  return pct > 50 ? "#5fd6a4" : pct > 20 ? "#ffc857" : "#ff7a59";
}

function fmtSessionClock(startedAt: number | null | undefined) {
  if (!startedAt) return "—";
  const s = Math.max(0, Math.floor((serverNow() - startedAt) / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

function ToggleRow({
  label,
  desc,
  checked,
  disabled,
  onToggle,
  children,
}: {
  label: string;
  desc: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  /** Ajustes que pertencem a este toggle (limiar/quantidade), mostrados logo abaixo dele. */
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg bg-tile px-3.5 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold leading-tight text-fg">{label}</div>
          <div className="mt-0.5 text-xs text-mute">{desc}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={label}
          disabled={disabled}
          onClick={onToggle}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
            checked ? "bg-success" : "bg-line-strong"
          }`}
        >
          <span
            className={`inline-block size-4 rounded-full transition-transform ${
              checked ? "translate-x-6 bg-void" : "translate-x-1 bg-mute"
            }`}
          />
        </button>
      </div>
      {/* Os ajustes só aparecem com a automação ligada: desligada, eles não fazem nada e só alongavam o modal. */}
      {children && checked && <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-line pt-3 sm:grid-cols-3">{children}</div>}
    </div>
  );
}

/**
 * Campo numérico que aplica sozinho ao sair do campo (ou Enter), como os toggles: não há botão "Salvar".
 * O valor mostrado acompanha a telemetria enquanto o campo não está em edição.
 */
function NumField({
  label,
  value,
  min,
  max,
  suffix,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max?: number;
  suffix?: string;
  disabled?: boolean;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);
  const commit = () => {
    setEditing(false);
    let n = Number(draft === "" ? value : draft);
    if (!Number.isFinite(n)) n = value;
    n = Math.max(min, max != null ? Math.min(max, Math.round(n)) : Math.round(n));
    setDraft(String(n));
    if (n !== value) onCommit(n);
  };
  return (
    <label className="block min-w-0 space-y-1">
      <span className="block truncate text-xs font-medium text-mute">{label}</span>
      <span className="relative block">
        <input
          className={`field w-full text-sm ${suffix ? "pr-7" : ""}`}
          inputMode="numeric"
          value={draft}
          disabled={disabled}
          onFocus={() => setEditing(true)}
          onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setDraft(String(value));
              e.stopPropagation();
            }
          }}
        />
        {suffix && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-mute">{suffix}</span>}
      </span>
    </label>
  );
}

function AutoGroup({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-line pt-5">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="font-display text-[15px] font-bold text-fg">{title}</h3>
        {hint && <span className="text-xs text-mute">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

const HUNT_MODES: { id: HuntMode; label: StrMsg; hint: StrMsg }[] = [
  { id: "manual", label: M.modoManual, hint: M.modoManualHint },
  { id: "fixa", label: M.modoFixa, hint: M.modoFixaHint },
  { id: "auto", label: M.modoAuto, hint: M.modoAutoHint },
];

/** Um único controle para a hunt: Manual, Fixa ou Automática (exclusivos entre si). */
function HuntModeSection({
  accId,
  auto,
  online,
  currentSlug,
  hunts,
  onMsg,
}: {
  accId: string;
  auto: AccountAutomation;
  online: boolean;
  currentSlug: string | null;
  hunts: Hunt[];
  onMsg: (m: { tone: "ok" | "error"; text: string } | null) => void;
}) {
  const t = useT();
  const mode = huntModeOf(auto);
  // "Fixa" escolhida sem hunt ainda: mostra o seletor e espera a escolha.
  const [uiMode, setUiMode] = useState<HuntMode | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setUiMode(null), [mode]);
  const shown = uiMode ?? mode;
  const prio = auto.autoBestHuntPriority || "xp";
  const reg = auto.autoBestHuntRegion || "all";
  const nameOf = (slug?: string | null) => hunts.find((h) => h.slug === slug)?.nome ?? slug ?? "";

  const apply = async (patch: AutomationPatch, okText: string) => {
    setBusy(true);
    onMsg(null);
    try {
      await actions.setAutomation(accId, patch);
      onMsg({ tone: "ok", text: okText });
    } catch (e) {
      onMsg({ tone: "error", text: e instanceof Error ? e.message : t(M.erroModo) });
    } finally {
      setBusy(false);
    }
  };

  const applyAuto = async (p: string, r: string) => {
    setBusy(true);
    onMsg(null);
    try {
      const sim = online ? await computeBestHuntSlug(accId, p as HuntOrder, r).catch(() => null) : null;
      await actions.setAutomation(accId, {
        autoBestHunt: true,
        autoBestHuntPriority: p,
        autoBestHuntRegion: r,
        ...(sim?.slug ? { autoBestHuntSlug: sim.slug } : {}),
      });
      onMsg({ tone: "ok", text: sim?.nome ? t(M.autoLigadaCom, { nome: sim.nome }) : t(M.autoLigada) });
    } catch (e) {
      onMsg({ tone: "error", text: e instanceof Error ? e.message : t(M.erroAuto) });
    } finally {
      setBusy(false);
    }
  };

  const pick = (m: HuntMode) => {
    if (busy || m === shown) return;
    if (m === "manual") {
      setUiMode(null);
      void apply({ autoBestHunt: false, huntSlug: "" }, t(M.modoManualOk));
    } else if (m === "auto") {
      setUiMode(null);
      void applyAuto(prio, reg);
    } else {
      const slug = auto.huntSlug || currentSlug;
      if (slug) void apply({ huntSlug: slug }, t(M.huntFixaOk, { nome: nameOf(slug) }));
      else setUiMode("fixa");
    }
  };

  const shownHint = HUNT_MODES.find((m) => m.id === shown)?.hint;

  return (
    <div className="space-y-3">
      <div className="flex rounded-full bg-tile p-1" role="radiogroup" aria-label={t(M.modoAria)}>
        {HUNT_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={shown === m.id}
            disabled={busy}
            onClick={() => pick(m.id)}
            className={`flex-1 rounded-full px-2 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 sm:text-sm ${
              shown === m.id ? "bg-brand text-void" : "text-mute hover:text-fg"
            }`}
          >
            {t(m.label)}
          </button>
        ))}
      </div>
      <p className="text-xs text-mute">{shownHint && t(shownHint)}</p>

      {shown === "fixa" && (
        <label className="block space-y-1">
          <span className="text-xs font-medium text-mute">{t(M.huntFixa)}</span>
          <select
            className="field w-full text-xs sm:text-sm"
            disabled={busy}
            value={auto.huntSlug ?? ""}
            onChange={(e) => e.target.value && void apply({ huntSlug: e.target.value }, t(M.huntFixaOk, { nome: nameOf(e.target.value) }))}
          >
            <option value="" disabled>
              {t(M.escolhaHunt)}
            </option>
            {hunts.map((h) => (
              <option key={h.slug} value={h.slug}>
                {t(M.huntOpcao, { nome: h.nome, nivel: h.nivel, regiao: h.regiao || h.area })}
              </option>
            ))}
          </select>
        </label>
      )}

      {shown === "auto" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-mute">{t(M.prioridade)}</span>
            <select className="field w-full text-xs sm:text-sm" disabled={busy} value={prio} onChange={(e) => void applyAuto(e.target.value, reg)}>
              {HUNT_PRIORITIES.map((o) => (
                <option key={o.id} value={o.id}>
                  {t(o.label)}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-mute">{t(M.regiao)}</span>
            <select className="field w-full text-xs sm:text-sm" disabled={busy} value={reg} onChange={(e) => void applyAuto(prio, e.target.value)}>
              {HUNT_REGIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {t(o.label)}
                </option>
              ))}
            </select>
          </label>
          {auto.autoBestHuntSlug && (
            <p className="text-xs text-mute sm:col-span-2">
              {t(M.melhorAgora, { nome: nameOf(auto.autoBestHuntSlug) })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function AllAccountPokemons({ accId, onOpenSheet }: { accId: string; onOpenSheet: (id: number, el: Element) => void }) {
  const t = useT();
  const { rows } = usePokemons(accId, 0);
  const top = (rows ?? []).slice().sort((a, b) => (b.power ?? 0) - (a.power ?? 0)).slice(0, 18);
  if (!rows) return <p className="text-xs text-mute">{t(M.carregandoPokes)}</p>;
  if (top.length === 0) return <p className="text-xs text-mute">{t(M.nenhumPoke)}</p>;
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {top.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={(e) => onOpenSheet(p.id, e.currentTarget)}
          className="flex items-center gap-2.5 rounded-lg bg-tile p-2 text-left transition-colors hover:bg-raised"
        >
          <PokemonSprite looktype={p.looktype} species={p.speciesId} size={36} shiny={p.shiny} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-xs font-semibold">
              <span className="truncate">{p.name}</span>
              {p.shiny && <ShinyMark />}
            </div>
            <div className="tnum text-[11px] text-mute">
              {t(M.nv)}{fmtShort(p.level)} · IV {p.ivTotal}
              {p.grade != null ? t(M.nota, { n: fmtDec(p.grade, 1) }) : ""}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}


export function AccountDetailModal({
  accId,
  open,
  onClose,
  onOpenLive,
  initialTab = "geral",
}: {
  accId: string;
  open: boolean;
  onClose: () => void;
  onOpenLive: () => void;
  /** Aba aberta ao abrir o modal (ex.: o resumo de automações do card abre direto em "automacao"). */
  initialTab?: DetailTab;
}) {
  const t = useT();
  const acc = useAccount(accId);
  useHideDeckViews(open);
  useScrollLock(open);
  const { data: huntCatalog } = useHuntCatalog(open ? accId : null);
  const openSheet = useSheet();
  const pause = usePauseToggle(accId);
  const [tab, setTab] = useState<DetailTab>(initialTab);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setMsg(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => {
      const root = dialogRef.current;
      if (!root) return;
      const first = root.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      (first ?? root).focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      const prev = prevFocusRef.current;
      if (prev && prev.isConnected) prev.focus();
    };
  }, [open]);

  const trapFocus = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (focusable.length === 0) {
      e.preventDefault();
      dialogRef.current.focus();
      return;
    }
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  useEscape(onClose, open);

  if (typeof document === "undefined" || !acc) return null;

  const pk = acc.pokemon;
  const hpPct = pk && pk.maxHp > 0 ? Math.max(0, Math.min(100, (pk.hp / pk.maxHp) * 100)) : 0;
  const team = acc.team ?? [];
  const auto = acc.automation;
  const accNum = accountNumber(accId);
  const online = acc.status === "online";
  const phase = connectPhase(acc);
  const combatLockSec = (acc.combatLockMs ?? 0) > 0 ? Math.ceil(acc.combatLockMs! / 1000) : 0;
  const err = msg?.tone === "error" ? msg : pause.error ? { tone: "error" as const, text: pause.error } : null;
  const shownMsg = err ?? msg;

  const openMonSheet = (monId: number, el: Element) => {
    openSheet({ kind: "own", account: accNum, id: monId }, el);
  };

  const goGlobal = (t: "inventario" | "capturas" | "mapa") => {
    onClose();
    goToTab(t, t === "mapa" ? undefined : accId);
  };

  /** Tudo na aba Automação aplica na hora pelo mesmo caminho (toggles ao clicar, números ao sair do campo). */
  const applyAuto = async (key: string, patch: AutomationPatch, okText?: string) => {
    setBusyKey(key);
    setMsg(null);
    try {
      await actions.setAutomation(accId, patch);
      if (okText) setMsg({ tone: "ok", text: okText });
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof Error ? e.message : t(M.erroAutomacao) });
    } finally {
      setBusyKey(null);
    }
  };
  const flip = (key: keyof AutomationPatch & keyof AccountAutomation) => () => {
    if (!auto) return;
    void applyAuto(String(key), { [key]: !auto[key] } as AutomationPatch);
  };

  const sendCenter = async () => {
    setBusyKey("center");
    setMsg(null);
    try {
      await actions.goCenter(accId);
      setMsg({ tone: "ok", text: t(M.centroOk) });
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof Error ? e.message : t(M.centroErro) });
    } finally {
      setBusyKey(null);
    }
  };

  const eq = acc?.equipped;
  const reviveName = eq?.revive?.name ?? (auto?.reviveId === 206 ? "Max Revive" : "Revive");
  const potionName = eq?.potion?.name ?? t(M.aPocao);
  const ballName = eq?.ball?.name ?? t(M.aBola);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-2.5 pt-4 backdrop-blur-sm sm:p-5 sm:pt-10"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          role="presentation"
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={t(M.dialogAria, { nick: acc.nick })}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97, transition: { duration: 0.15 } }}
            transition={{ duration: 0.24, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={trapFocus}
            className="dialog flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden outline-none sm:max-h-[calc(100dvh-5rem)]"
          >
            {/* Cabeçalho */}
            <div className="border-b border-line px-4 pt-3.5 sm:px-6 sm:pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    disabled={!pk?.id}
                    onClick={(e) => pk?.id && openMonSheet(pk.id, e.currentTarget)}
                    title={pk?.id ? t(M.fichaAtivo) : undefined}
                    className="flex size-12 shrink-0 items-center justify-center rounded-full bg-tile transition-colors hover:bg-raised disabled:cursor-default"
                  >
                    <PokemonSprite looktype={pk?.looktype} species={pk?.speciesId} size={42} shiny={pk?.shiny} />
                  </button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-display text-lg font-bold leading-tight sm:text-xl">{acc.nick}</h2>
                      <StatusPill status={phase ? "connecting" : acc.status} paused={acc.paused} state={acc.state} reason={acc.lastReason} />
                      <ModeBadge control={acc.control} />
                    </div>
                    <p className="tnum mt-1 truncate text-xs text-mute sm:text-sm">
                      {t(M.treinadorNv, { n: fmtShort(acc.level) })}
                      {acc.map ? ` · ${acc.map.label}` : ""}
                      {acc.huntName ? ` · Hunt ${acc.huntName}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      onClose();
                      onOpenLive();
                    }}
                  >
                    <Sword className="size-3.5 text-danger" aria-hidden />
                    {t(M.batalha)}
                  </button>
                  {online && (
                    <button
                      type="button"
                      disabled={busyKey === "center" || combatLockSec > 0}
                      title={combatLockSec > 0 ? t(M.travaCombate, { n: combatLockSec }) : undefined}
                      onClick={() => void sendCenter()}
                      className="btn"
                    >
                      <HeartPulse className="size-3.5 text-danger" aria-hidden />
                      {combatLockSec > 0 ? `${t(M.centro)} (${combatLockSec}s)` : t(M.centro)}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pause.busy}
                    title={pause.title}
                    onClick={() => {
                      setMsg(null);
                      void pause.toggle();
                    }}
                    className="btn"
                  >
                    {pause.paused ? <Play className="size-3.5 text-success" aria-hidden /> : <Pause className="size-3.5 text-brand" aria-hidden />}
                    {pause.label}
                  </button>
                  <button type="button" onClick={onClose} aria-label={t(M.fechar)} className="ml-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-mute transition-colors hover:bg-raised hover:text-fg">
                    <X className="size-[18px]" aria-hidden />
                  </button>
                </div>
              </div>

              {/* Barra de Abas */}
              <div className="-mb-px mt-3 flex flex-wrap gap-x-3 gap-y-1 sm:gap-5" role="tablist">
                {TABS.map(({ id: tid, label, shortLabel, Icon }) => (
                  <button
                    key={tid}
                    type="button"
                    role="tab"
                    aria-selected={tab === tid}
                    data-active={tab === tid}
                    onClick={() => setTab(tid)}
                    className={`inline-flex shrink-0 items-center gap-1 border-b-2 pb-2.5 pt-1 text-xs font-medium transition-colors sm:gap-1.5 sm:text-sm ${tab === tid ? "border-brand text-fg" : "border-transparent text-mute hover:text-fg"}`}
                  >
                    <Icon className="size-3.5" aria-hidden />
                    <span className="sm:hidden">{t(shortLabel)}</span>
                    <span className="hidden sm:inline">{t(label)}</span>
                    {tid === "equipe" && team.length > 0 && (
                      <span className="tnum rounded-full bg-raised px-1.5 text-[11px] text-mute">{team.length}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Conteúdo rolável */}
            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
              {shownMsg && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-medium sm:text-sm ${
                    shownMsg.tone === "ok" ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
                  }`}
                >
                  {shownMsg.text}
                </div>
              )}

              {/* ABA 1: VISÃO GERAL (só o que o card não mostra) */}
              {tab === "geral" && (
                <div className="space-y-5">
                  {/* Pokémon Ativo + HP */}
                  <section className="rounded-lg bg-tile p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <PokemonSprite looktype={pk?.looktype} species={pk?.speciesId} size={56} shiny={pk?.shiny} />
                        <div>
                          <div className="flex items-center gap-1.5 text-base font-semibold">
                            <span>{pk?.name ?? t(M.semAtivo)}</span>
                            {pk?.shiny && <ShinyMark />}
                            {pk?.level != null && <span className="tnum text-sm font-medium text-mute">{t(M.nv)} {fmtShort(pk.level)}</span>}
                          </div>
                          <div className="tnum mt-0.5 text-xs text-mute">
                            HP:{" "}
                            <b className="text-fg">
                              {pk ? `${fmtShort(pk.hp)} / ${fmtShort(pk.maxHp)} (${Math.round(hpPct)}%)` : "—"}
                            </b>
                          </div>
                        </div>
                      </div>
                      {pk?.id && (
                        <button
                          type="button"
                          onClick={(e) => openMonSheet(pk.id!, e.currentTarget)}
                          className="btn"
                        >
                          <Sparkles className="size-3.5 text-mute" aria-hidden />
                          {t(M.verFicha)}
                        </button>
                      )}
                    </div>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-void">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${hpPct}%`, backgroundColor: hpColor(hpPct) }}
                      />
                    </div>
                  </section>

                  {/* Conexão & Sessão */}
                  <div className="grid gap-x-6 gap-y-5 border-t border-line pt-5 sm:grid-cols-2">
                    <div className="space-y-1.5 text-xs text-mute sm:text-sm">
                      <div className="mb-2 font-display text-[15px] font-bold text-fg">{t(M.conexao)}</div>
                      <div>
                        {t(M.modo)} <b className="text-fg">{acc.control?.mode === "browser" ? t(M.navegador) : t(M.direto)}</b>
                      </div>
                      {acc.lastReason ? <div className="text-warning">{t(M.ultimoAviso, { r: acc.lastReason })}</div> : <div className="text-mute">{t(M.semAvisos)}</div>}
                    </div>
                    <div className="space-y-1.5 text-xs text-mute sm:text-sm">
                      <div className="mb-2 font-display text-[15px] font-bold text-fg">{t(M.sessao)}</div>
                      <div>
                        {t(M.tempoSessao)} <b className="tnum text-fg">{fmtSessionClock(acc.session?.startedAt)}</b>
                      </div>
                      {acc.captured && (
                        <div>
                          {t(M.capturasSessao, { ok: acc.captured.session, fail: acc.captured.failed })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Boosts ativos */}
                  {acc.boosts && acc.boosts.length > 0 && (
                    <div className="space-y-3 border-t border-line pt-5">
                      <div className="font-display text-[15px] font-bold text-fg">
                        {t(M.boostsAtivos)} <span className="font-sans text-sm font-normal text-mute">({acc.boosts.length})</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {acc.boosts.map((b) => {
                          const sec = b.expiresAt ? Math.max(0, Math.floor((b.expiresAt - serverNow()) / 1000)) : null;
                          const left =
                            sec == null
                              ? null
                              : sec < 60
                                ? "<1m"
                                : sec < 3600
                                  ? `${Math.floor(sec / 60)}m`
                                  : sec < 86400
                                    ? `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`
                                    : `${Math.floor(sec / 86400)}d ${Math.floor((sec % 86400) / 3600)}h`;
                          return (
                            <div
                              key={b.key}
                              className="inline-flex items-center gap-2 rounded-lg bg-tile px-3 py-2 text-xs"
                            >
                              <BoostIcon src={b.icon} />
                              <div>
                                <div className="font-semibold text-fg">
                                  {b.name}
                                  {b.detail && <span className="ml-1 text-success">{b.detail}</span>}
                                </div>
                                {left && <div className="tnum text-[11px] text-mute">{t(M.restam, { left })}</div>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Atalhos para as abas globais, já filtradas por esta conta */}
                  <div className="flex flex-wrap gap-2 border-t border-line pt-5">
                    <button type="button" className="btn" onClick={() => goGlobal("inventario")}>
                      <Package className="size-3.5 text-mute" aria-hidden />
                      {t(M.invConta)}
                      <ExternalLink className="size-3 text-mute" aria-hidden />
                    </button>
                    <button type="button" className="btn" onClick={() => goGlobal("capturas")}>
                      <Target className="size-3.5 text-mute" aria-hidden />
                      {t(M.capConta)}
                      <ExternalLink className="size-3 text-mute" aria-hidden />
                    </button>
                  </div>
                </div>
              )}

              {/* ABA 2: EQUIPE & POKÉMONS */}
              {tab === "equipe" && (
                <div className="space-y-5">
                  <section>
                    <TeamManager accId={accId} />
                  </section>

                  <section className="space-y-3 border-t border-line pt-5">
                    <h3 className="font-display text-[15px] font-bold text-fg">
                      {t(M.melhoresPokes)} <span className="font-sans text-sm font-normal text-mute">{t(M.porPoder)}</span>
                    </h3>
                    <AllAccountPokemons accId={accId} onOpenSheet={openMonSheet} />
                  </section>
                </div>
              )}

              {/* ABA 3: AUTOMAÇÃO (fonte única das automações da conta) */}
              {tab === "automacao" && (
                <div className="space-y-5">
                  <ControlPanel accId={accId} onNavigate={onClose} />
                  <p className="text-xs text-mute">
                    {t(M.tudoNaHora)}
                  </p>
                  {auto ? (
                    <>
                      <AutoGroup title={t(M.grpHunt)}>
                        <HuntModeSection
                          accId={accId}
                          auto={auto}
                          online={online}
                          currentSlug={acc.hunt?.slug ?? null}
                          hunts={huntCatalog?.hunts ?? []}
                          onMsg={setMsg}
                        />
                      </AutoGroup>

                      <AutoGroup title={t(M.grpCombate)}>
                        <div className="mb-2.5 rounded-lg bg-tile px-3.5 py-3">
                          <div className="text-sm font-semibold leading-tight text-fg">{t(M.itensUsados)}</div>
                          <div className="mt-0.5 text-xs text-mute">{t(M.itensUsadosDesc)}</div>
                          <div className="mt-3 grid gap-2 sm:grid-cols-3">
                            <EquipPicker kind="potion" accId={accId} label={t(M.pocaoEq)} item={eq?.potion} options={eq?.options?.potion} />
                            <EquipPicker kind="ball" accId={accId} label={t(M.bolaEq)} item={eq?.ball} options={eq?.options?.ball} />
                            <EquipPicker kind="revive" accId={accId} label={t(M.reviveEq)} item={eq?.revive} options={eq?.options?.revive} />
                          </div>
                        </div>
                        {/* Uma coluna, como a Loja: em duas colunas os cards com campo de % ficavam mais altos e a grade ficava torta.
                            Ordem por assunto: poção (cura e reserva), revive, Centro. */}
                        <div className="space-y-2">
                          <ToggleRow
                            label={t(M.curaJogo, { pct: auto.hpLimiarPct ?? 40 })}
                            desc={online ? t(M.curaJogoDesc) : t(M.precisaOnline)}
                            checked={auto.gameAutoPotion}
                            disabled={busyKey === "gameAutoPotion" || !online}
                            onToggle={flip("gameAutoPotion")}
                          >
                            <NumField
                              label={online ? t(M.curaAbaixo) : t(M.curaSoOnline)}
                              value={auto.hpLimiarPct ?? (auto.hpLimiar != null ? Math.round(auto.hpLimiar * 100) : 40)}
                              min={10}
                              max={95}
                              suffix="%"
                              disabled={!online}
                              onCommit={(n) => void applyAuto("hpLimiarPct", { hpLimiarPct: n }, t(M.curaAgora, { n }))}
                            />
                          </ToggleRow>
                          <ToggleRow
                            label={t(M.fallback)}
                            desc={t(M.fallbackDesc)}
                            checked={auto.autoPotionFallback}
                            disabled={busyKey === "autoPotionFallback"}
                            onToggle={flip("autoPotionFallback")}
                          />
                          <ToggleRow
                            label={t(M.reviveLabel)}
                            desc={online ? t(M.reviveDesc, { nome: reviveName }) : t(M.precisaOnline)}
                            checked={Boolean(auto.gameAutoRevive)}
                            disabled={busyKey === "gameAutoRevive" || !online}
                            onToggle={flip("gameAutoRevive")}
                          />
                          <ToggleRow
                            label={t(M.autoCentro, { pct: auto.autoCenterHpPct })}
                            desc={t(M.autoCentroDesc)}
                            checked={auto.autoCenter}
                            disabled={busyKey === "autoCenter"}
                            onToggle={flip("autoCenter")}
                          >
                            <NumField label={t(M.centroAbaixo)} value={auto.autoCenterHpPct} min={5} max={80} suffix="%" onCommit={(n) => void applyAuto("autoCenterHpPct", { autoCenterHpPct: n })} />
                          </ToggleRow>
                        </div>
                      </AutoGroup>

                      <AutoGroup
                        title={t(M.grpLoja)}
                        hint={auto.goldReserve > 0 ? t(M.pisoGold, { n: fmtShort(auto.goldReserve) }) : t(M.semPiso)}
                      >
                        <div className="space-y-2">
                          <ToggleRow
                            label={t(M.reporPocoes)}
                            desc={t(M.compraDesc, { qtd: auto.potionQty, min: auto.potionThreshold, nome: potionName })}
                            checked={auto.autoPotion}
                            disabled={busyKey === "autoPotion"}
                            onToggle={flip("autoPotion")}
                          >
                            <NumField label={t(M.reporAbaixo)} value={auto.potionThreshold} min={0} onCommit={(n) => void applyAuto("potionThreshold", { potionThreshold: n })} />
                            <NumField label={t(M.comprarQtd)} value={auto.potionQty} min={1} onCommit={(n) => void applyAuto("potionQty", { potionQty: n })} />
                          </ToggleRow>
                          <ToggleRow
                            label={t(M.reporBolas)}
                            desc={t(M.compraDesc, { qtd: auto.ballQty, min: auto.ballThreshold, nome: ballName })}
                            checked={auto.autoBallRestock}
                            disabled={busyKey === "autoBallRestock"}
                            onToggle={flip("autoBallRestock")}
                          >
                            <NumField label={t(M.reporAbaixo)} value={auto.ballThreshold} min={0} onCommit={(n) => void applyAuto("ballThreshold", { ballThreshold: n })} />
                            <NumField label={t(M.comprarQtd)} value={auto.ballQty} min={1} onCommit={(n) => void applyAuto("ballQty", { ballQty: n })} />
                          </ToggleRow>
                          <ToggleRow
                            label={t(M.reporRevive)}
                            desc={t(M.compraDesc, { qtd: auto.reviveQty ?? 20, min: auto.reviveThreshold ?? 5, nome: reviveName })}
                            checked={Boolean(auto.autoReviveRestock)}
                            disabled={busyKey === "autoReviveRestock"}
                            onToggle={flip("autoReviveRestock")}
                          >
                            <NumField label={t(M.reporAbaixo)} value={auto.reviveThreshold ?? 5} min={0} onCommit={(n) => void applyAuto("reviveThreshold", { reviveThreshold: n })} />
                            <NumField label={t(M.comprarQtd)} value={auto.reviveQty ?? 20} min={1} onCommit={(n) => void applyAuto("reviveQty", { reviveQty: n })} />
                          </ToggleRow>
                        </div>
                      </AutoGroup>

                      <AutoGroup title={t(M.grpOutros)}>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <ToggleRow
                            label={t(M.capturaAuto)}
                            desc={t(M.capturaDesc)}
                            checked={auto.autoCatch}
                            disabled={busyKey === "autoCatch"}
                            onToggle={flip("autoCatch")}
                          />
                          <ToggleRow
                            label={t(M.passe)}
                            desc={t(M.passeDesc)}
                            checked={Boolean(auto.autoPassClaim)}
                            disabled={busyKey === "autoPassClaim"}
                            onToggle={flip("autoPassClaim")}
                          />
                          <ToggleRow
                            label={t(M.pvp)}
                            desc={t(M.pvpDesc)}
                            checked={auto.pvpAuto}
                            disabled={busyKey === "pvpAuto"}
                            onToggle={flip("pvpAuto")}
                          />
                        </div>
                      </AutoGroup>

                      <details className="group border-t border-line pt-5">
                        <summary className="cursor-pointer font-display text-[15px] font-bold text-fg">{t(M.avancado)}</summary>
                        <div className="mt-3 space-y-2.5">
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            <NumField label={t(M.reservaGold)} value={auto.goldReserve} min={0} onCommit={(n) => void applyAuto("goldReserve", { goldReserve: n })} />
                          </div>
                          <p className="text-[11px] text-mute">
                            {t(M.avancadoNota)}
                          </p>
                          <ToggleRow
                            label={t(M.voltar)}
                            desc={t(M.voltarDesc)}
                            checked={Boolean(auto.autoVoltarHunt)}
                            disabled={busyKey === "autoVoltarHunt" || !online}
                            onToggle={flip("autoVoltarHunt")}
                          />
                        </div>
                      </details>
                    </>
                  ) : (
                    <p className="text-xs text-mute">{t(M.indisponivel)}</p>
                  )}
                </div>
              )}

              {tab === "rotinas" && <FeaturesTab accId={accId} />}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
