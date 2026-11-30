import { AnimatePresence, motion, useDragControls, type PanInfo } from "framer-motion";
import { Bot, ChevronDown, Clock, Crosshair, Crown, FlaskConical, Heart, HeartPulse, Info, MapPin, Pause, Play, ShoppingCart, Star, Sword, Swords, Target } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AccountDetailModal, type DetailTab } from "@/components/AccountDetailModal";
import { ItemSprite, PokemonSprite, ShinyMark } from "@/components/Sprites";
import { HpBar, TEAM_SIZE, teamSlots } from "@/components/TeamManager";
import { EquipPopover } from "@/components/EquipPopover";
import { LiveModal } from "@/components/LiveModal";
import { CenterControl } from "@/components/CenterControl";
import { AutomationGateButton, AutomationPausedStrip, ModeBadge } from "@/components/AccountControl";
import { StaleChip, StatusPill } from "@/components/StatusPill";
import { AccountCardSkeleton, ConnectingPill, LoadBar, Shimmer } from "@/components/Loading";
import { connectPhase, hasNoData } from "@/lib/connecting";
import { XpMedallion, XpRace, XpSpark, XpVersus } from "@/components/XpMeters";
import { AnimatedNumber, Coin, ConfirmDialog, GoldPerHourIcon } from "@/components/ui";
import { actions } from "@/lib/actions";
import { automationCount, huntModeLabel, huntModeOf, prettySlug } from "@/lib/automation";
import { goToTab } from "@/lib/nav";
import { accountNumber, useSheet } from "@/lib/sheet";
import { serverNow, useAccount } from "@/lib/telemetry";
import type { AccountAutomation, EquippedItem } from "@/lib/types";
import { usePauseToggle } from "@/lib/usePauseToggle";
import { type CardStyle, useCardStyle } from "@/lib/cardStyle";
import { dragState, justDragged } from "@/lib/useCardOrder";
import { fmtDuration, fmtInt, fmtShort } from "@/lib/utils";
import type { AccountLocation, ActiveBoost, MapInfo } from "@/lib/types";
import { msgs, useLocale, useT } from "@/lib/i18n";
import { useItemLabel } from "@/lib/lang";

const m = msgs({
  boosts: { pt: "Boosts", en: "Boosts", es: "Boosts" },
  resta: { pt: " · resta {left}", en: " · {left} left", es: " · quedan {left}" },
  localAtual: { pt: "Local atual: {label}", en: "Current location: {label}", es: "Ubicación actual: {label}" },
  mapaRaros: { pt: "{label}: itens raros ×{mult}", en: "{label}: rare items ×{mult}", es: "{label}: objetos raros ×{mult}" },
  mapa: { pt: "Mapa: {label}", en: "Map: {label}", es: "Mapa: {label}" },
  equipAria: { pt: "{label}: {name}, {qty} unidades. Trocar", en: "{label}: {name}, {qty} units. Change", es: "{label}: {name}, {qty} unidades. Cambiar" },
  escolher: { pt: "Escolher {label}", en: "Choose {label}", es: "Elegir {label}" },
  equipTitle: { pt: "{label}: {name}. Toque para trocar", en: "{label}: {name}. Tap to change", es: "{label}: {name}. Toca para cambiar" },
  equipHint: { pt: "{label}: {name}. Clique para trocar", en: "{label}: {name}. Click to change", es: "{label}: {name}. Haz clic para cambiar" },
  escolherPocao: { pt: "Clique para escolher a poção", en: "Click to choose the potion", es: "Haz clic para elegir la poción" },
  escolherBola: { pt: "Clique para escolher a bola", en: "Click to choose the ball", es: "Haz clic para elegir la ball" },
  escolherRevive: { pt: "Clique para escolher o revive", en: "Click to choose the revive", es: "Haz clic para elegir el revivir" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  ouroHora: { pt: "Gold por hora", en: "Gold per hour", es: "Oro por hora" },
  abatesHora: { pt: "Abates por hora", en: "Kills per hour", es: "Bajas por hora" },
  xpHora: { pt: "XP por hora", en: "XP per hour", es: "XP por hora" },
  ultimaSessao: { pt: "Última sessão", en: "Last session", es: "Última sesión" },
  pocaoEq: { pt: "Poção equipada", en: "Equipped potion", es: "Poción equipada" },
  bolaEq: { pt: "Bola equipada", en: "Equipped ball", es: "Ball equipada" },
  reviveEq: { pt: "Revive equipado", en: "Equipped revive", es: "Revivir equipado" },
  pocaoCurto: { pt: "Poção", en: "Potion", es: "Poción" },
  bolaCurto: { pt: "Bola", en: "Ball", es: "Ball" },
  reviveCurto: { pt: "Revive", en: "Revive", es: "Revive" },
  abatesNestaHunt: {
    pt: (v: { n: number }) => <><AnimatedNumber value={v.n} /> abates nesta hunt</>,
    en: (v: { n: number }) => <><AnimatedNumber value={v.n} /> kills in this hunt</>,
    es: (v: { n: number }) => <><AnimatedNumber value={v.n} /> bajas en esta hunt</>,
  },
  unidXp: { pt: "XP/h", en: "XP/h", es: "XP/h" },
  unidOuro: { pt: "Gold/h", en: "Gold/h", es: "Oro/h" },
  unidAbates: { pt: "abates/h", en: "kills/h", es: "bajas/h" },
  nestaHunt: { pt: "{n} nesta hunt", en: "{n} in this hunt", es: "{n} en esta hunt" },
  tempoSessao: { pt: "Tempo da sessão", en: "Session time", es: "Tiempo de sesión" },
  shiniesVistos: { pt: "Shinies vistos", en: "Shinies seen", es: "Shinies vistos" },
  shiniesCapturados: { pt: "Shinies capturados", en: "Shinies caught", es: "Shinies capturados" },
  tipCura: {
    pt: (v: { on: boolean; pct: number }) => `Cura automática ${v.on ? `ligada (≤ ${v.pct}% HP)` : "desligada"}`,
    en: (v: { on: boolean; pct: number }) => `Auto heal ${v.on ? `on (≤ ${v.pct}% HP)` : "off"}`,
    es: (v: { on: boolean; pct: number }) => `Curación automática ${v.on ? `activada (≤ ${v.pct}% HP)` : "desactivada"}`,
  },
  tipCentro: {
    pt: (v: { on: boolean; pct: number }) => `Auto-Centro ${v.on ? `ligado (≤ ${v.pct}% HP)` : "desligado"}`,
    en: (v: { on: boolean; pct: number }) => `Auto-Center ${v.on ? `on (≤ ${v.pct}% HP)` : "off"}`,
    es: (v: { on: boolean; pct: number }) => `Auto-Centro ${v.on ? `activado (≤ ${v.pct}% HP)` : "desactivado"}`,
  },
  tipLoja: { pt: "Reposição na loja: {n}/3 (poção, bola, revive)", en: "Shop restock: {n}/3 (potion, ball, revive)", es: "Reposición en la tienda: {n}/3 (poción, ball, revivir)" },
  tipCaptura: {
    pt: (v: { on: boolean }) => `Captura automática ${v.on ? "ligada" : "desligada"}`,
    en: (v: { on: boolean }) => `Auto catch ${v.on ? "on" : "off"}`,
    es: (v: { on: boolean }) => `Captura automática ${v.on ? "activada" : "desactivada"}`,
  },
  resumoTitle: {
    pt: "{on} de {total} automações ligadas. {tips}. Clique para ajustar",
    en: "{on} of {total} automations on. {tips}. Click to adjust",
    es: "{on} de {total} automatizaciones activadas. {tips}. Haz clic para ajustar",
  },
  resumoAria: {
    pt: "Automações: {on} de {total} ligadas. Abrir ajustes",
    en: "Automations: {on} of {total} on. Open settings",
    es: "Automatizaciones: {on} de {total} activadas. Abrir ajustes",
  },
  resumoDesligada: {
    pt: "desligada · {on}/{total} configuradas",
    en: "off · {on}/{total} set",
    es: "apagada · {on}/{total} configuradas",
  },
  resumoDesligadaTitle: {
    pt: "Automação desligada ({on} de {total} configuradas). {tips}. Clique para ajustar",
    en: "Automation off ({on} of {total} set). {tips}. Click to adjust",
    es: "Automatización desactivada ({on} de {total} configuradas). {tips}. Haz clic para ajustar",
  },
  resumoDesligadaAria: {
    pt: "Automação desligada: {on} de {total} configuradas. Abrir ajustes",
    en: "Automation off: {on} of {total} set. Open settings",
    es: "Automatización desactivada: {on} de {total} configuradas. Abrir ajustes",
  },
  verFicha: { pt: "Ver ficha completa de {name}", en: "View full details for {name}", es: "Ver ficha completa de {name}" },
  detalhesTitle: {
    pt: "Abrir painel detalhado da conta (abas: Visão Geral, Equipe, Automação)",
    en: "Open the account's detailed view (tabs: Overview, Team, Automation)",
    es: "Abrir el panel detallado de la cuenta (pestañas: Resumen, Equipo, Automatización)",
  },
  detalhesAria: { pt: "Abrir detalhes de {nick}", en: "Open details for {nick}", es: "Abrir detalles de {nick}" },
  detalhes: { pt: "Detalhes", en: "Details", es: "Detalles" },
  batalhaTitle: { pt: "Batalha: acompanhar o combate em tempo real", en: "Battle: follow the fight in real time", es: "Batalla: sigue el combate en tiempo real" },
  batalhaAria: { pt: "Ver a batalha de {nick}", en: "Watch {nick}'s battle", es: "Ver la batalla de {nick}" },
  batalha: { pt: "Batalha", en: "Battle", es: "Batalla" },
  erro: { pt: "Erro: {e}", en: "Error: {e}", es: "Error: {e}" },
  cancelarPausa: { pt: "Cancelar a pausa pedida e continuar na hunt", en: "Cancel the requested pause and keep hunting", es: "Cancelar la pausa pedida y seguir en la hunt" },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  nivelTreinador: { pt: "Nível do treinador", en: "Trainer level", es: "Nivel del entrenador" },
  treinCurto: { pt: "Trein. ", en: "Tr. ", es: "Entr. " },
  treinador: { pt: "Treinador ", en: "Trainer ", es: "Entrenador " },
  nv: { pt: "Nv.", en: "Lv.", es: "Nv." },
  pokeEquipado: { pt: "Pokémon equipado", en: "Equipped Pokémon", es: "Pokémon equipado" },
  carregando: { pt: "Carregando a conta…", en: "Loading account…", es: "Cargando la cuenta…" },
  aguardando: {
    pt: "⏳ Aguardando fim do combate para ir ao Pokécentro e pausar (sem reconectar)…",
    en: "⏳ Waiting for the fight to end to go to the Pokémon Center and pause (no reconnect)…",
    es: "⏳ Esperando el fin del combate para ir al Centro Pokémon y pausar (sin reconectar)…",
  },
  pausada: {
    pt: "🏥 Conta pausada no Pokécentro — desconectada (não tenta reconectar).",
    en: "🏥 Account paused at the Pokémon Center — disconnected (won't try to reconnect).",
    es: "🏥 Cuenta pausada en el Centro Pokémon — desconectada (no intenta reconectar).",
  },
  pausadaCombinada: {
    pt: "🏥 Conta pausada no Pokécentro (desconectada) · automação desativada.",
    en: "🏥 Account paused at the Pokémon Center (disconnected) · automation off.",
    es: "🏥 Cuenta pausada en el Centro Pokémon (desconectada) · automatización desactivada.",
  },
  esperaMotivo: {
    pt: "Em espera para reconectar (cooldown do jogo).",
    en: "Waiting to reconnect (game cooldown).",
    es: "En espera para reconectar (cooldown del juego).",
  },
  ropeTitle: {
    pt: "Usa 1 Escape Rope para ir ao Centro Pokémon imediatamente sem perder XP e pausar",
    en: "Uses 1 Escape Rope to go to the Pokémon Center right away without losing XP, then pauses",
    es: "Usa 1 Escape Rope para ir al Centro Pokémon de inmediato sin perder XP y pausar",
  },
  desistirTitle: {
    pt: "Desistir do combate (centro.desistir): vai ao Pokécentro imediatamente e pausa",
    en: "Forfeit the fight (centro.desistir): goes to the Pokémon Center right away and pauses",
    es: "Rendirse en el combate (centro.desistir): va al Centro Pokémon de inmediato y pausa",
  },
  desistirConfirm: {
    pt: "Desistir do combate em {nick}, ir ao Centro Pokémon e pausar?\n\nAviso do jogo: desistir em combate pode custar até 10% do XP do nível atual (0% no Boost dos Atrasados).",
    en: "Forfeit the fight on {nick}, go to the Pokémon Center and pause?\n\nGame warning: forfeiting a fight can cost up to 10% of the current level's XP (0% with the Latecomers Boost).",
    es: "¿Rendirte en el combate en {nick}, ir al Centro Pokémon y pausar?\n\nAviso del juego: rendirte en combate puede costar hasta el 10% del XP del nivel actual (0% con el Boost de los Atrasados).",
  },
  paradaCentro: {
    pt: "🏥 Desistiu da hunt — parada no Pokécentro, online. Use Centro → Voltar para a hunt.",
    en: "🏥 Forfeited the hunt — parked at the Pokémon Center, online. Use Center → Back to the hunt.",
    es: "🏥 Se rindió en la hunt — parada en el Centro Pokémon, en línea. Usa Centro → Volver a la hunt.",
  },
  saindoHunt: {
    pt: "⏳ Saindo da hunt: indo ao Pokécentro…",
    en: "⏳ Leaving the hunt: heading to the Pokémon Center…",
    es: "⏳ Saliendo de la hunt: yendo al Centro Pokémon…",
  },
  desistirTitulo: { pt: "Desistir do combate?", en: "Forfeit the fight?", es: "¿Rendirse en el combate?" },
  sairAgora: { pt: "🏳️ Sair agora", en: "🏳️ Leave now", es: "🏳️ Salir ahora" },
  equipe: { pt: "Equipe", en: "Team", es: "Equipo" },
  gerenciar: { pt: "Gerenciar", en: "Manage", es: "Gestionar" },
  slotVazio: { pt: "Slot {n} vazio", en: "Slot {n} empty", es: "Espacio {n} vacío" },
  vazio: { pt: "vazio", en: "empty", es: "vacío" },
  membroTitle: {
    pt: "{name} Nv.{level} · HP {hp}/{max} ({pct}%){ativo} — clique para abrir a ficha",
    en: "{name} Lv.{level} · HP {hp}/{max} ({pct}%){ativo} — click to open details",
    es: "{name} Nv.{level} · HP {hp}/{max} ({pct}%){ativo} — haz clic para abrir la ficha",
  },
  ativoSuf: { pt: " · ativo", en: " · active", es: " · activo" },
  ativoSelo: { pt: "ATIVO", en: "ACTIVE", es: "ACTIVO" },
  tornarAtivo: { pt: "Tornar {name} o Pokémon ativo", en: "Make {name} the active Pokémon", es: "Hacer de {name} el Pokémon activo" },
  ativar: { pt: "Ativar {name}", en: "Activate {name}", es: "Activar {name}" },
  ativarCurto: { pt: "Ativar", en: "Activate", es: "Activar" },
  abates: { pt: "{n} abates", en: "{n} kills", es: "{n} bajas" },
  naFila: { pt: " → {name} (na fila)", en: " → {name} (queued)", es: " → {name} (en cola)" },
  modoTitle: {
    pt: "Modo de hunt (Manual, Fixa ou Automática). Clique para mudar",
    en: "Hunt mode (Manual, Fixed or Automatic). Click to change",
    es: "Modo de hunt (Manual, Fija o Automática). Haz clic para cambiar",
  },
  pokemons: { pt: "{n} Pokémon", en: "{n} Pokémon", es: "{n} Pokémon" },
});
// No map da equipe "m" é o Pokémon; lá as mensagens vêm por este apelido.
const msg = m;

export type CardMode = "resumo" | "sessao";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Cronômetro HH:MM:SS desde o início da sessão (relógio do servidor). */
export function SessionClock({ startedAt }: { startedAt: number | null | undefined }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(i);
  }, []);
  if (!startedAt) return <span>—</span>;
  const s = Math.max(0, Math.floor((serverNow() - startedAt) / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="tnum">
      {p(Math.floor(s / 3600))}:{p(Math.floor((s % 3600) / 60))}:{p(s % 60)}
    </span>
  );
}

// Itens raros acompanhados na sessão (ícones do próprio jogo).
// Rótulos iguais aos usados no backend (session_stats.ITEM_LABELS) e no webhook do Discord.
export const SESSION_ITEMS = [
  { key: "boss", label: "Bronze Boss Token", icon: "/assets/site/assets/items/bronze_boss_token.png" },
  { key: "key", label: "Fragmento de Chave", icon: "/img/itens/fragmento-chave.png" },
  { key: "shinyStone", label: "Fragmento de Shiny Stone", icon: "/img/itens/shiny-stone.png" },
  { key: "bike", label: "Fragmento de Bicicleta", icon: "/img/itens/fragmento-bicicleta.png" },
] as const;

/**
 * Bloco ícone + valor. Celular: uma linha compacta (ícone e valor, sem rótulo).
 * Desktop (sm+): ícone grande à esquerda, rótulo e valor empilhados.
 */
function Tile({
  icon,
  label,
  hint,
  ariaLabel,
  showLabel = false,
  children,
  className = "",
  onPress,
  bare = false,
}: {
  icon: React.ReactNode;
  label: string;
  /** Mostra o rótulo também no celular (ex.: aba Sessão). */
  showLabel?: boolean;
  /** Só ícone + conteúdo: o conteúdo monta as próprias linhas (sem o rótulo fixo em cima). */
  bare?: boolean;
  hint?: string;
  ariaLabel?: string;
  children: React.ReactNode;
  className?: string;
  /** Torna o bloco clicável (abre o seletor). Recebe o próprio elemento para ancorar o popover. */
  onPress?: (el: HTMLElement) => void;
}) {
  const press = onPress
    ? {
        role: "button" as const,
        tabIndex: 0,
        "aria-haspopup": "dialog" as const,
        "aria-label": ariaLabel ?? label,
        onClick: (e: React.MouseEvent<HTMLElement>) => !justDragged() && onPress(e.currentTarget),
        onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onPress(e.currentTarget);
          }
        },
      }
    : {};
  return (
    <motion.div
      title={hint ?? label}
      whileTap={onPress ? { scale: 0.98 } : undefined}
      {...press}
      className={`${onPress ? "cursor-pointer transition-colors duration-150 hover:bg-raised focus-visible:outline focus-visible:outline-1 focus-visible:outline-edge " : ""}tile flex min-w-0 items-center ${
        showLabel
          ? "gap-2 px-2.5 py-2 sm:gap-2.5 sm:px-3"
          : "gap-1.5 px-2 py-1.5 sm:grid sm:grid-cols-[auto_1fr] sm:grid-rows-[auto_auto] sm:gap-x-2.5 sm:gap-y-0.5 sm:px-2.5 sm:py-2"
      } ${className}`}
    >
      <span className={`flex shrink-0 items-center justify-center ${showLabel ? "size-6 sm:size-8" : "size-5 sm:row-span-2 sm:size-8"}`}>{icon}</span>
      {bare ? (
        <div className="min-w-0 flex-1">{children}</div>
      ) : showLabel ? (
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-[11px] leading-tight text-mute sm:text-xs">{label}</div>
          <div className="mt-0.5 min-w-0 truncate text-sm font-semibold leading-tight">{children}</div>
        </div>
      ) : (
        <>
          <div className="hidden truncate text-xs leading-none text-mute sm:block">{label}</div>
          <div className="min-w-0 truncate text-sm font-semibold leading-tight">{children}</div>
        </>
      )}
    </motion.div>
  );
}

/** Formata o tempo restante de um boost (ex.: "3d 4h", "2h 15m", "18m", "<1m"). */
function fmtBoostLeft(expiresAt?: number | null): string | null {
  if (!expiresAt) return null;
  const s = Math.max(0, Math.floor((expiresAt - serverNow()) / 1000));
  if (s <= 0) return null;
  if (s < 60) return "<1m";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (h < 24) return remM > 0 ? `${h}h ${remM}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `${d}d ${remH}h` : `${d}d`;
}

function BoostIcon({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <span aria-hidden>⚡</span>;
  return (
    <img
      src={src}
      alt=""
      width={14}
      height={14}
      onError={() => setFailed(true)}
      className="size-3.5 object-contain [image-rendering:pixelated]"
    />
  );
}

export function BoostsBar({ boosts, className = "mt-3" }: { boosts?: ActiveBoost[]; className?: string }) {
  const t = useT();
  const [, tick] = useState(0);
  const hasTimed = Boolean(boosts?.some((b) => b.expiresAt));
  useEffect(() => {
    if (!hasTimed) return;
    const i = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(i);
  }, [hasTimed]);

  const active = (boosts ?? []).filter((b) => !b.expiresAt || b.expiresAt > serverNow());
  if (active.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`}>
      <span className="mr-1 hidden shrink-0 text-xs text-mute sm:inline">{t(m.boosts)}</span>
      {active.map((b) => {
        const left = fmtBoostLeft(b.expiresAt);
        return (
          <span
            key={b.key}
            title={`${b.name}${b.detail ? ` (${b.detail})` : ""}${left ? t(m.resta, { left }) : ""}`}
            className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand"
          >
            <BoostIcon src={b.icon} />
            <span>{b.name}</span>
            {b.detail && <span className="opacity-75">{b.detail}</span>}
            {left && <span className="tnum text-mute">· {left}</span>}
          </span>
        );
      })}
    </div>
  );
}

/** Mapa ou local atual da conta (Centro Pokémon, Arena de Boss, Safari, Casa, ou o Mapa da Hunt). */
export function LocationChip({ location, map }: { location?: AccountLocation | null; map?: MapInfo | null }) {
  const t = useT();
  if (location && location.kind !== "hunt") {
    const styles: Record<string, { icon: string; cls: string }> = {
      center: { icon: "🏥", cls: "bg-success/10 text-success" },
      boss: { icon: "⚔️", cls: "bg-danger/10 text-danger" },
      safari: { icon: "🌿", cls: "bg-success/10 text-success" },
      house: { icon: "🏠", cls: "bg-tile text-fg" },
      mythic: { icon: "✨", cls: "bg-brand/10 text-brand" },
      idle: { icon: "⏸", cls: "bg-tile text-mute" },
    };
    const st = styles[location.kind] ?? { icon: "📍", cls: "bg-tile text-fg" };
    return (
      <span
        className={`inline-flex max-w-full shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${st.cls}`}
        title={`${t(m.localAtual, { label: location.label })}${location.detail ? ` (${location.detail})` : ""}`}
      >
        <span aria-hidden>{st.icon}</span>
        <span className="truncate">{location.label}</span>
      </span>
    );
  }
  return <MapChip map={map} />;
}

/** Mapa onde a conta caça. Em Outland mostra o nível dela e o multiplicador de itens raros (como no jogo). */
function MapChip({ map }: { map?: MapInfo | null }) {
  const t = useT();
  const loc = useLocale();
  if (!map) return null;
  const o = map.outland;
  return (
    <span
      className={`inline-flex max-w-full shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${o ? "bg-brand/10 text-brand" : "bg-tile text-fg"}`}
      title={o ? t(m.mapaRaros, { label: map.label, mult: o.mult }) : t(m.mapa, { label: map.label })}
    >
      <MapPin className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{map.label}</span>
      {o && <span className="tnum opacity-75">×{loc === "en-US" ? String(o.mult) : String(o.mult).replace(".", ",")}</span>}
    </span>
  );
}

/** Bloco de número: ícone, rótulo e valor, sem moldura própria. */
function Stat({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="flex size-5 shrink-0 items-center justify-center sm:size-6">{icon}</span>
      <div className="min-w-0">
        <div className="text-xs leading-none text-mute">{label}</div>
        <div className="mt-1 truncate text-sm font-semibold leading-tight sm:text-base">{children}</div>
      </div>
    </div>
  );
}

/** Celular: "×79". Desktop: "Golden Potion ×79". Só no modelo Padrão. */
/**
 * Item equipado no card Padrão: tipo e estoque numa linha e o nome inteiro na outra (antes o nome dividia a linha com
 * o estoque e virava "Golden P…"; no celular nem aparecia, só "×120").
 */
function EquipTile({ item, label, fullLabel, hint, onPress }: { item?: EquippedItem | null; label: string; fullLabel: string; hint: string; onPress?: (el: HTMLElement) => void }) {
  const t = useT();
  return (
    <Tile
      icon={<ItemSprite icon={item?.icon} size={28} alt={item?.name} />}
      label={label}
      hint={hint}
      ariaLabel={item ? t(m.equipAria, { label: fullLabel, name: item.name, qty: fmtInt(item.qty) }) : t(m.escolher, { label: fullLabel.toLowerCase() })}
      onPress={onPress}
      bare
      className="!gap-1 !px-1.5 !py-1.5 sm:!flex sm:!gap-2.5 sm:!px-2.5 sm:!py-2"
    >
      <span className="flex min-w-0 items-baseline justify-between gap-1 text-[10px] font-normal leading-none text-mute sm:text-xs">
        <span className="truncate">{label}</span>
        {item && (
          <span className={`tnum shrink-0 font-medium ${item.qty > 0 ? "" : "text-danger"}`}>
            ×<AnimatedNumber value={item.qty} />
          </span>
        )}
      </span>
      <span className="mt-0.5 block line-clamp-2 break-words text-[11px] font-semibold leading-tight sm:text-sm" title={item?.name}>
        {item?.name ?? "—"}
      </span>
    </Tile>
  );
}

/** Poção ou bola equipada como botão compacto; ao tocar abre o seletor para trocar. */
function EquipChip({ item, label, onPress, block = false }: { item?: EquippedItem | null; label: string; onPress?: (el: HTMLElement) => void; block?: boolean }) {
  const t = useT();
  return (
    <button
      type="button"
      disabled={!onPress}
      aria-haspopup="dialog"
      aria-label={item ? t(m.equipAria, { label, name: item.name, qty: fmtInt(item.qty) }) : t(m.escolher, { label: label.toLowerCase() })}
      title={item ? t(m.equipTitle, { label, name: item.name }) : t(m.escolher, { label: label.toLowerCase() })}
      onClick={(e) => !justDragged() && onPress?.(e.currentTarget)}
      className={`inline-flex min-h-10 min-w-0 items-center gap-1.5 rounded-full bg-tile py-1 pl-1.5 pr-2.5 text-sm font-semibold transition-colors enabled:hover:bg-raised enabled:active:scale-[.98] disabled:cursor-default ${block ? "w-full" : ""}`}
    >
      <ItemSprite icon={item?.icon} size={26} alt="" />
      {item ? (
        <>
          <span className={`min-w-0 text-xs leading-tight sm:text-sm ${block ? "line-clamp-2" : "line-clamp-2 sm:truncate"}`}>{item.name}</span>
          <span className="tnum shrink-0 text-mute sm:text-fg">×<AnimatedNumber value={item.qty} /></span>
        </>
      ) : (
        <span className="text-mute">—</span>
      )}
      {onPress && <ChevronDown className="ml-auto hidden size-3.5 shrink-0 text-mute min-[360px]:block" aria-hidden />}
    </button>
  );
}

function ResumoBody({ id, variant }: { id: string; variant: CardStyle }) {
  const t = useT();
  const acc = useAccount(id);
  const [picker, setPicker] = useState<{ kind: "ball" | "potion" | "revive"; anchor: DOMRect } | null>(null);
  if (!acc) return null;
  const potion = acc.equipped?.potion;
  const ball = acc.equipped?.ball;
  const revive = acc.equipped?.revive;
  const options = acc.equipped?.options;
  // Abates por hora da hunt atual (só depois de 1 minuto, para o número não oscilar no começo).
  const killsPerHour = acc.hunt && acc.hunt.minutes >= 1 ? Math.round(acc.hunt.kills / (acc.hunt.minutes / 60)) : null;
  const open = (kind: "ball" | "potion" | "revive") => (el: HTMLElement) => setPicker({ kind, anchor: el.getBoundingClientRect() });
  const pk = acc.pokemon;
  const isLive = acc.status === "online" && !acc.paused;
  const trainer = { level: acc.level, bar: acc.xp, perHour: isLive ? acc.xpPerHour : undefined };
  const mon = { level: pk?.level, bar: pk?.xp, name: pk?.name, fallbackPerHour: isLive ? acc.xpPerHour : undefined };

  const xpHour = (
    <span className={isLive ? "text-success" : "text-mute"}>
      +<AnimatedNumber value={acc.xpPerHour} />
    </span>
  );
  const unitHour = <span className="text-xs font-normal text-mute"> /h</span>;
  const stats = (
    <div className={`grid grid-cols-2 gap-x-3 gap-y-3 rounded-well bg-tile px-3 py-2.5 sm:grid-cols-4 ${!isLive ? "opacity-75" : ""}`}>
      {!isLive && (
        <div className="col-span-2 text-[11px] font-medium text-mute sm:col-span-4">{t(m.ultimaSessao)}</div>
      )}
      <Stat icon={<Coin kind="gold" />} label={t(m.gold)}><AnimatedNumber value={acc.gold} /></Stat>
      <Stat icon={<Coin kind="gem" />} label={t(m.gemas)}><AnimatedNumber value={acc.gems} /></Stat>
      <Stat icon={<GoldPerHourIcon />} label={t(m.ouroHora)}>
        <span className={isLive ? "text-coin" : "text-mute"}>+<AnimatedNumber value={acc.goldPerHour} /></span>
        {unitHour}
      </Stat>
      <Stat icon={<Swords className={`size-full ${isLive ? "text-fg" : "text-mute"}`} />} label={t(m.abatesHora)}>
        <span className={isLive ? "" : "text-mute"}>{killsPerHour == null ? "—" : <AnimatedNumber value={killsPerHour} />}</span>
        {unitHour}
      </Stat>
    </div>
  );
  const equipChips = (block: boolean) => (
    <>
      <EquipChip item={potion} label={t(m.pocaoEq)} onPress={options ? open("potion") : undefined} block={block} />
      <EquipChip item={ball} label={t(m.bolaEq)} onPress={options ? open("ball") : undefined} block={block} />
      <EquipChip item={revive} label={t(m.reviveEq)} onPress={options?.revive ? open("revive") : undefined} block={block} />
    </>
  );
  const chips = <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">{equipChips(false)}</div>;
  const huntKills =
    acc.hunt && acc.hunt.kills > 0 ? (
      <span className="tnum text-xs font-medium text-mute">
        {t(m.abatesNestaHunt, { n: acc.hunt.kills })}
      </span>
    ) : null;
  const xpRow = (
    <div className="mb-3 flex items-center justify-between gap-2 text-sm">
      <span className="text-mute">
        {t(m.xpHora)}
        {!isLive && <span className="ml-1.5 text-xs">· {t(m.ultimaSessao)}</span>}
      </span>
      <span className={`font-display text-base font-bold ${!isLive ? "opacity-75" : ""}`}>{xpHour}</span>
    </div>
  );
  const popover = (
    <AnimatePresence>
      {picker && options && (
        <EquipPopover
          key={picker.kind}
          kind={picker.kind}
          accId={id}
          options={options[picker.kind] ?? []}
          selectedId={(picker.kind === "ball" ? ball : picker.kind === "revive" ? revive : potion)?.id}
          anchor={picker.anchor}
          onClose={() => setPicker(null)}
        />
      )}
    </AnimatePresence>
  );

  // ---------------------------------------------------------------- Padrão (o card de antes dos modelos)
  if (variant === "padrao") {
    const rate = (label: string, tone: string, value: React.ReactNode, unit: string, foot?: React.ReactNode) => (
      <div className="min-w-0 px-2.5 first:pl-0 last:pr-0 sm:px-4" title={label}>
        <div className="truncate text-xs text-mute">{label}</div>
        <div className={`mt-1.5 truncate font-display text-lg font-bold leading-none tracking-tight sm:text-[1.6rem] ${tone}`}>
          {value}
          <span className="hidden font-sans text-xs font-medium tracking-normal text-mute sm:inline"> {unit}</span>
        </div>
        {foot}
      </div>
    );
    return (
      <div className="space-y-3">
        {/* Rendimento: o que mais importa no card, só número e cor (cinza + "Última sessão" se não estiver online). */}
        <div className={!isLive ? "opacity-75" : ""}>
          {!isLive && <p className="mb-1 text-[11px] font-medium text-mute">{t(m.ultimaSessao)}</p>}
          <div className="grid grid-cols-3 divide-x divide-line">
            {rate(t(m.xpHora), isLive ? "text-success" : "text-mute", <>+<AnimatedNumber value={acc.xpPerHour} /></>, t(m.unidXp))}
            {rate(t(m.ouroHora), isLive ? "text-coin" : "text-mute", <>+<AnimatedNumber value={acc.goldPerHour} /></>, t(m.unidOuro))}
            {rate(
              t(m.abatesHora),
              isLive ? "text-fg" : "text-mute",
              killsPerHour == null ? "—" : <AnimatedNumber value={killsPerHour} />,
              t(m.unidAbates),
              huntKills && <div className="tnum mt-1 truncate text-xs text-mute">{t(m.nestaHunt, { n: fmtShort(acc.hunt!.kills) })}</div>,
            )}
          </div>
        </div>
        {/* Saldo e itens equipados: informação de apoio, em tom mais baixo. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line pt-2.5 text-sm">
          <span className="inline-flex items-center gap-1.5" title={t(m.gold)}>
            <Coin kind="gold" size={16} />
            <span className="text-mute">{t(m.gold)}</span>
            <span className="font-semibold"><AnimatedNumber value={acc.gold} /></span>
          </span>
          <span className="inline-flex items-center gap-1.5" title={t(m.gemas)}>
            <Coin kind="gem" size={16} />
            <span className="text-mute">{t(m.gemas)}</span>
            <span className="font-semibold"><AnimatedNumber value={acc.gems} /></span>
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <EquipTile item={potion} label={t(m.pocaoCurto)} fullLabel={t(m.pocaoEq)} hint={potion ? t(m.equipHint, { label: t(m.pocaoEq), name: potion.name }) : t(m.escolherPocao)} onPress={options ? open("potion") : undefined} />
          <EquipTile item={ball} label={t(m.bolaCurto)} fullLabel={t(m.bolaEq)} hint={ball ? t(m.equipHint, { label: t(m.bolaEq), name: ball.name }) : t(m.escolherBola)} onPress={options ? open("ball") : undefined} />
          <EquipTile item={revive} label={t(m.reviveCurto)} fullLabel={t(m.reviveEq)} hint={revive ? t(m.equipHint, { label: t(m.reviveEq), name: revive.name }) : t(m.escolherRevive)} onPress={options?.revive ? open("revive") : undefined} />
        </div>
        {popover}
      </div>
    );
  }

  // ---------------------------------------------------------------- Medalhão
  if (variant === "medalhao") {
    return (
      <div className="space-y-2 sm:space-y-2.5">
        <div className="tile px-3 py-3 sm:px-5 sm:py-4">
          {xpRow}
          <XpMedallion trainer={trainer} mon={mon} sprite={<PokemonSprite looktype={pk?.looktype} size={64} />} />
        </div>
        {stats}
        {chips}
        {popover}
      </div>
    );
  }

  // ---------------------------------------------------------------- Versus
  if (variant === "versus") {
    return (
      <div className="space-y-2 sm:space-y-2.5">
        <div className="tile px-2.5 py-3 sm:px-4 sm:py-4">
          <XpVersus trainer={trainer} mon={mon}>
            <div className="flex flex-col items-center gap-2.5 text-center">
              <div className="flex size-14 items-center justify-center rounded-full bg-raised sm:size-16">
                <span className="origin-center scale-[.8] sm:scale-100"><PokemonSprite looktype={pk?.looktype} size={52} /></span>
              </div>
              <div>
                <div className="flex items-center justify-center gap-1 text-xs leading-none text-mute">
                  <Star className={`size-3.5 ${isLive ? "text-success" : "text-mute"}`} aria-hidden /> {t(m.xpHora)}
                </div>
                <div className={`mt-1.5 font-display text-2xl font-bold leading-none tracking-tight sm:text-3xl ${!isLive ? "opacity-75" : ""}`}>{xpHour}</div>
                {!isLive && <div className="mt-1 text-[10px] text-mute">{t(m.ultimaSessao)}</div>}
              </div>
              <div className="w-full max-w-[200px]"><XpSpark id={id} color={isLive ? "#5fd6a4" : "rgb(var(--mute))"} /></div>
              <div className="flex w-full max-w-[200px] flex-col gap-1.5">{equipChips(true)}</div>
            </div>
          </XpVersus>
        </div>
        {stats}
        {huntKills && <p className="text-right">{huntKills}</p>}
        {popover}
      </div>
    );
  }

  // ---------------------------------------------------------------- Corrida
  return (
    <div className="space-y-2 sm:space-y-2.5">
      <div className="tile px-3 py-3 sm:px-4">
        {xpRow}
        <XpRace
          trainer={trainer}
          mon={mon}
          trainerRunner={<Crown className="size-5 text-brand" aria-hidden />}
          monRunner={<span className="origin-center scale-[.55]"><PokemonSprite looktype={pk?.looktype} size={52} /></span>}
        />
      </div>
      {stats}
      {chips}
      {popover}
    </div>
  );
}

function SessaoBody({ id }: { id: string }) {
  const t = useT();
  const itemLabel = useItemLabel();
  const acc = useAccount(id);
  if (!acc) return null;
  const isLive = acc.status === "online" && !acc.paused;
  // Outland só dropa itens raros e as outras áreas só têm shinies: mostra o que faz sentido para a hunt atual.
  // O que já rendeu na sessão continua aparecendo, mesmo ao trocar de área, até zerar a sessão.
  const sh = acc.session?.shinies;
  const outland = acc.session?.outland ?? null;
  const showShinies = !!sh && (outland === false || sh.seen + sh.captured > 0);
  const showItems = outland !== false || SESSION_ITEMS.some((it) => (acc.session?.items[it.key] ?? 0) > 0);
  return (
    <div className={`space-y-1.5 sm:space-y-2.5 ${!isLive ? "opacity-80" : ""}`}>
      {!isLive && <p className="text-[11px] font-medium text-mute">{t(m.ultimaSessao)}</p>}
      <Tile icon={<Clock className="size-5 text-mute sm:size-6" />} label={t(m.tempoSessao)} showLabel className="sm:py-2.5">
        <span className={`font-display text-xl font-bold leading-none tracking-tight sm:text-3xl ${isLive ? "text-fg" : "text-mute"}`}>
          <SessionClock startedAt={acc.session?.startedAt} />
        </span>
      </Tile>
      {showShinies && sh && (
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5">
          <Tile icon={<span className="text-xl">✨</span>} label={t(m.shiniesVistos)} showLabel>
            <span className="font-display font-bold sm:text-2xl"><AnimatedNumber value={sh.seen} /></span>
          </Tile>
          <Tile icon={<span className="text-xl">✨</span>} label={t(m.shiniesCapturados)} showLabel>
            <span className="font-display font-bold sm:text-2xl"><AnimatedNumber value={sh.captured} /></span>
          </Tile>
        </div>
      )}
      {showItems && (
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5">
        {SESSION_ITEMS.map((it) => (
          <Tile key={it.key} icon={<ItemSprite icon={it.icon} size={32} alt={itemLabel(it.label)} />} label={itemLabel(it.label)} showLabel>
            <span className="font-display font-bold sm:text-2xl">
              <AnimatedNumber value={acc.session?.items[it.key] ?? 0} />
            </span>
          </Tile>
        ))}
        </div>
      )}
    </div>
  );
}

/** Resumo das automações no card ("8/10" + ícones das críticas); o ajuste fica só na aba Automação do modal. */
function AutomationSummary({ auto, gatePaused, onOpen }: { auto: AccountAutomation; gatePaused: boolean; onOpen: () => void }) {
  const t = useT();
  const { on, total } = automationCount(auto);
  const restock = [auto.autoPotion, auto.autoBallRestock, Boolean(auto.autoReviveRestock)];
  const restockOn = restock.filter(Boolean).length;
  const icons: { key: string; on: boolean; partial?: boolean; Icon: typeof Bot; tip: string }[] = [
    { key: "cura", on: auto.gameAutoPotion, Icon: FlaskConical, tip: t(m.tipCura, { on: auto.gameAutoPotion, pct: auto.hpLimiarPct ?? 40 }) },
    { key: "centro", on: auto.autoCenter, Icon: HeartPulse, tip: t(m.tipCentro, { on: auto.autoCenter, pct: auto.autoCenterHpPct }) },
    { key: "loja", on: restockOn > 0, partial: restockOn > 0 && restockOn < 3, Icon: ShoppingCart, tip: t(m.tipLoja, { n: restockOn }) },
    { key: "captura", on: auto.autoCatch, Icon: Target, tip: t(m.tipCaptura, { on: auto.autoCatch }) },
  ];
  const tips = icons.map((i) => i.tip).join(" · ");
  return (
    <button
      type="button"
      title={gatePaused ? t(m.resumoDesligadaTitle, { on, total, tips }) : t(m.resumoTitle, { on, total, tips })}
      aria-label={gatePaused ? t(m.resumoDesligadaAria, { on, total }) : t(m.resumoAria, { on, total })}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      className="inline-flex items-center gap-1.5 rounded-full bg-tile px-2 py-0.5 text-xs font-medium text-mute transition-colors hover:bg-raised hover:text-fg"
    >
      <Bot className={`size-3.5 ${gatePaused ? "text-mute" : "text-fg"}`} aria-hidden />
      <span className="tnum">
        {gatePaused ? t(m.resumoDesligada, { on, total }) : `${on}/${total}`}
      </span>
      {icons.map(({ key, on: isOn, partial, Icon }) => {
        const cls = gatePaused || !isOn ? "text-mute" : partial ? "text-warning" : "text-success";
        return (
          <span key={key} className={`relative inline-flex items-center justify-center ${cls}`} aria-hidden>
            <Icon className="size-3.5" />
            {!isOn && <span className="pointer-events-none absolute h-[1.5px] w-4 -rotate-45 rounded-full bg-current" />}
          </span>
        );
      })}
    </button>
  );
}

/** Arrastar para trocar de lugar: `canDrag` só no computador; `onDragOver` recebe o ponto do ponteiro. */
export interface CardDrag {
  canDrag: boolean;
  onDragOver: (id: string, point: { x: number; y: number }) => void;
}

const HOLD_MS = 380; // quanto tempo segurar o card no celular para "levantar" e poder arrastar
const HOLD_SLOP = 10; // se o dedo andar mais que isso antes, é rolagem e não segurar
const SCROLL_EDGE = 84; // faixa junto à borda da tela que rola a página durante o arrasto

function AccountCardImpl({ id, mode, index = 0, drag }: { id: string; mode: CardMode; index?: number; drag?: CardDrag }) {
  const t = useT();
  const acc = useAccount(id);
  const openSheet = useSheet();
  const cardStyle = useCardStyle();
  const controls = useDragControls();
  const [lifted, setLifted] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>("geral");
  const pause = usePauseToggle(id);
  const [centerError, setCenterError] = useState<string | null>(null);
  const [forfeitOpen, setForfeitOpen] = useState(false);
  const [autoBusy, setAutoBusy] = useState<string | null>(null);
  const openDetail = (t: DetailTab = "geral") => {
    setDetailTab(t);
    setDetailOpen(true);
  };
  const closeLive = useCallback(() => setLiveOpen(false), []);
  const closeDetail = useCallback(() => setDetailOpen(false), []);
  const openLiveFromDetail = useCallback(() => setLiveOpen(true), []);
  const liftedRef = useRef(false);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const ptr = useRef({ x: 0, y: 0 }); // posição do dedo na tela durante o arrasto
  // Celular/tablet (sem mouse): segurar o card levanta e libera o arrasto; o toque normal continua rolando a página.
  const touchMode = !!drag && !drag.canDrag;

  const clearHold = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  const drop = () => {
    clearHold();
    if (liftedRef.current) {
      liftedRef.current = false;
      setLifted(false);
    }
  };
  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!touchMode || e.pointerType !== "touch" || (e.target as HTMLElement).closest("a,button,input,select,textarea")) return;
    const native = e.nativeEvent;
    clearHold();
    hold.current = {
      x: e.clientX,
      y: e.clientY,
      timer: window.setTimeout(() => {
        hold.current = null;
        liftedRef.current = true;
        ptr.current = { x: native.clientX, y: native.clientY };
        setLifted(true);
        navigator.vibrate?.(18);
        controls.start(native);
      }, HOLD_MS),
    };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const h = hold.current;
    if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > HOLD_SLOP) clearHold(); // o dedo andou: é rolagem
  };

  // Com o card levantado, o toque não pode rolar a página (o cancelável só vale antes de a rolagem começar).
  useEffect(() => {
    if (!touchMode) return;
    const block = (e: TouchEvent) => {
      if (liftedRef.current && e.cancelable) e.preventDefault();
    };
    document.addEventListener("touchmove", block, { passive: false });
    return () => document.removeEventListener("touchmove", block);
  }, [touchMode]);

  // Arrastando perto da borda de cima/baixo, a página rola para dar para levar o card mais longe.
  useEffect(() => {
    if (!lifted || !drag) return;
    let raf = 0;
    const step = () => {
      const { x, y } = ptr.current;
      const bottom = window.innerHeight - 150; // acima da barra de abas
      const dy = y < SCROLL_EDGE ? -(SCROLL_EDGE - y) / 5 : y > bottom ? (y - bottom) / 5 : 0;
      if (dy) {
        window.scrollBy(0, Math.max(-16, Math.min(16, dy)));
        drag.onDragOver(id, { x: x + window.scrollX, y: y + window.scrollY });
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [lifted, drag, id]);

  if (!acc) return null;

  const pk = acc.pokemon;
  const hpPct = pk && pk.maxHp > 0 ? Math.min(100, (pk.hp / pk.maxHp) * 100) : 0;
  const hpColor = hpPct > 50 ? "#5fd6a4" : hpPct > 20 ? "#ffc857" : "#ff7a59";
  const phase = connectPhase(acc); // conectando: animação no lugar de escurecer
  const noData = hasNoData(acc); // nem dado ao vivo nem salvo: esqueleto no lugar de zeros
  const isLive = acc.status === "online" && !acc.paused;

  return (
    <motion.article
      layout="position"
      data-card-id={id}
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: isLive ? 1 : acc.status === "offline" ? 0.78 : 0.88, y: 0, scale: 1 }}
      transition={{
        duration: 0.5,
        ease: EASE,
        delay: Math.min(index, 6) * 0.07,
        // Troca de lugar: mola rápida, sem o atraso da entrada.
        layout: { type: "spring", stiffness: 420, damping: 36, delay: 0 },
      }}
      drag={!!drag}
      dragListener={!!drag?.canDrag}
      dragControls={controls}
      dragSnapToOrigin
      dragMomentum={false}
      dragElastic={0.14}
      whileDrag={{ scale: 1.02, zIndex: 40, boxShadow: "0 22px 44px -12px rgba(0,0,0,.6), 0 0 0 1px rgb(var(--brand) / .6)" }}
      onDrag={(_: unknown, info: PanInfo) => {
        ptr.current = { x: info.point.x - window.scrollX, y: info.point.y - window.scrollY };
        drag?.onDragOver(id, info.point);
      }}
      onDragEnd={() => {
        dragState.endedAt = performance.now();
        drop();
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={drop}
      onPointerCancel={drop}
      onClick={(e) => {
        if (justDragged()) return;
        if ((e.target as HTMLElement).closest("button,a,input,select,textarea,[role='button']")) return;
        openDetail();
      }}
      onContextMenu={touchMode ? (e) => e.preventDefault() : undefined}
      aria-busy={phase ? true : undefined}
      className={`card relative p-3 sm:p-4 ${drag?.canDrag ? "cursor-grab active:cursor-grabbing" : touchMode ? "select-none [-webkit-touch-callout:none]" : ""} ${lifted ? "ring-1 ring-brand" : ""}`}
    >
      {phase && <LoadBar className="inset-x-4" />}
      <header className="flex items-start gap-3 sm:gap-3.5">
        {(cardStyle === "corrida" || cardStyle === "padrao") && (
        <motion.button
          type="button"
          disabled={!pk?.id}
          title={pk?.id ? t(m.verFicha, { name: pk.name }) : undefined}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (!justDragged() && pk?.id) openSheet({ kind: "own", account: accountNumber(id), id: pk.id }, e.currentTarget);
          }}
          whileHover={{ scale: 1.04 }}
          transition={{ type: "spring", stiffness: 320, damping: 20 }}
          className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-tile transition-colors enabled:hover:bg-raised disabled:cursor-default sm:size-14"
        >
          <span className="origin-center scale-[.72] sm:scale-100">
            <PokemonSprite looktype={pk?.looktype} species={pk?.speciesId} size={52} shiny={pk?.shiny} />
          </span>
        </motion.button>
        )}

        <div className="min-w-0 flex-1">
          {/* Nome sozinho na primeira linha (só o selo VIP ao lado); ações e status logo abaixo. */}
          <h3 className="flex min-w-0 items-center gap-2 text-lg font-bold leading-tight sm:text-xl" title={acc.nick}>
            <span className="truncate">{acc.nick}</span>
            {acc.vip && (
              <span className="shrink-0 rounded-full bg-brand/10 px-2 py-0.5 font-sans text-xs font-medium text-brand">VIP</span>
            )}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="-ml-2 flex flex-wrap items-center gap-0.5">
              <button
                type="button"
                title={t(m.detalhesTitle)}
                aria-label={t(m.detalhesAria, { nick: acc.nick })}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!justDragged()) openDetail();
                }}
                className="inline-flex min-h-7 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-medium leading-none sm:h-7 sm:flex-row sm:gap-1 sm:rounded-full sm:py-0 sm:text-xs transition-colors active:scale-95 text-mute hover:bg-raised hover:text-fg"
              >
                <Info className="size-3.5" aria-hidden />
                <span>{t(m.detalhes)}</span>
              </button>
              <button
                type="button"
                title={t(m.batalhaTitle)}
                aria-label={t(m.batalhaAria, { nick: acc.nick })}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!justDragged()) setLiveOpen(true);
                }}
                className="inline-flex min-h-7 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-medium leading-none sm:h-7 sm:flex-row sm:gap-1 sm:rounded-full sm:py-0 sm:text-xs transition-colors active:scale-95 text-mute hover:bg-raised hover:text-fg"
              >
                <Sword className={`size-3.5 ${acc.status === "online" ? "text-danger" : "text-mute"}`} aria-hidden />
                <span>{t(m.batalha)}</span>
              </button>
              <button
                type="button"
                disabled={pause.busy}
                title={pause.error ? t(m.erro, { e: pause.error }) : pause.pending ? t(m.cancelarPausa) : pause.title}
                aria-label={`${pause.label} ${acc.nick}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (justDragged()) return;
                  void pause.toggle();
                }}
                className={`inline-flex min-h-7 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-medium leading-none sm:h-7 sm:flex-row sm:gap-1 sm:rounded-full sm:py-0 sm:text-xs transition-colors active:scale-95 disabled:opacity-50 ${
                  acc.paused ? "bg-success/10 text-success hover:bg-success/15" : "text-mute hover:bg-raised hover:text-fg"
                }`}
              >
                {acc.paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
                <span>{pause.pending ? t(m.cancelar) : pause.label}</span>
              </button>
              <CenterControl accId={id} onError={setCenterError} />
              <AutomationGateButton accId={id} nick={acc.nick} />
            </div>
            <span className="flex shrink-0 items-center gap-1.5">
              {acc.stale && <StaleChip at={acc.staleAt} />}
              {phase ? <ConnectingPill label={phase} /> : <StatusPill status={acc.status} paused={acc.paused} state={acc.state} reason={acc.lastReason} />}
            </span>
          </div>
          {noData ? (
            <div className="mt-2 space-y-2" aria-hidden>
              <Shimmer className="h-4 w-56 max-w-full" />
              <Shimmer className="h-1.5 w-full" />
            </div>
          ) : (
            <>
          {/* Onde a conta está, como conecta e (no Padrão e na aba Sessão) os níveis: uma linha de apoio, em tom baixo. */}
          <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-mute sm:text-sm">
            <LocationChip location={acc.location} map={acc.map} />
            <ModeBadge
              control={acc.control}
              onClick={acc.control?.mode === "browser" ? () => goToTab("navegador", id) : undefined}
            />
            {/* Nos modelos com barras de XP os níveis já aparecem no bloco; no Padrão e na aba Sessão ficam aqui. */}
            <span className={`min-w-0 items-center gap-x-1.5 ${mode === "sessao" || cardStyle === "padrao" ? "flex" : "hidden"}`}>
              <span className="tnum shrink-0" title={t(m.nivelTreinador)}>
                <span className="sm:hidden">{t(m.treinCurto)}</span>
                <span className="hidden sm:inline">{t(m.treinador)}</span>
                {t(m.nv)} {fmtShort(acc.level)}
              </span>
              <span aria-hidden className="text-line-strong">·</span>
              <span className="flex min-w-0 items-center gap-1" title={t(m.pokeEquipado)}>
                <span className="truncate">{pk?.name ?? "—"}</span>
                {pk?.level != null && <span className="tnum shrink-0">{t(m.nv)} {fmtShort(pk.level)}</span>}
                {pk?.shiny && <ShinyMark />}
              </span>
            </span>
          </div>
          {/* Barra de HP + valor numérico visível */}
          <div className="mt-2 flex items-center gap-2">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-tile"
              title={pk ? `${fmtShort(pk.hp)} / ${fmtShort(pk.maxHp)} HP` : undefined}
            >
              <motion.div
                className="h-full rounded-full"
                animate={{ width: `${hpPct}%`, backgroundColor: hpColor }}
                transition={{ duration: 0.6, ease: EASE }}
              />
            </div>
            {pk && pk.maxHp > 0 && (
              <span className="tnum inline-flex shrink-0 items-center gap-1 text-xs font-medium leading-none text-mute">
                <Heart className="size-3 fill-current" style={{ color: hpColor }} aria-hidden />
                <span className="text-fg">{fmtShort(pk.hp)}</span>/{fmtShort(pk.maxHp)}
                <span className="hidden sm:inline">({Math.round(hpPct)}%)</span>
              </span>
            )}
          </div>
            </>
          )}
        </div>
      </header>

      {noData ? (
        <AccountCardSkeleton label={phase ?? t(m.carregando)} />
      ) : (
        <>
      {!acc.paused && <AutomationPausedStrip accId={id} />}

      {acc.paused && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-well bg-brand/10 px-3 py-2 text-xs text-brand">
          <span className="min-w-0 flex-1 leading-snug">
            {acc.farmPausePending
              ? t(m.aguardando)
              : acc.control?.paused
                ? t(m.pausadaCombinada)
                : t(m.pausada)}
          </span>
          <div className="flex shrink-0 flex-wrap items-center gap-1">
            {acc.farmPausePending && (acc.escapeRopes ?? 0) > 0 && (
              <button
                type="button"
                disabled={pause.busy}
                title={t(m.ropeTitle)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  void pause.setPaused(true, "rope");
                }}
                className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-fg transition-colors hover:bg-raised disabled:opacity-50"
              >
                🪢 Rope (×{acc.escapeRopes})
              </button>
            )}
            {acc.farmPausePending && (
              <button
                type="button"
                disabled={pause.busy}
                title={t(m.desistirTitle)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setForfeitOpen(true);
                }}
                className="rounded-full bg-danger/10 px-2.5 py-0.5 text-xs font-medium text-danger transition-colors hover:bg-danger/20 disabled:opacity-50"
              >
                {t(m.sairAgora)}
              </button>
            )}
          </div>
        </div>
      )}

      {acc.status === "paused_cooldown" && !acc.paused && (
        <p className="mt-2.5 rounded-well bg-tile px-3 py-2 text-xs leading-snug text-mute">
          ⏳ {acc.lastReason || t(m.esperaMotivo)}
        </p>
      )}

      {acc.farmPaused && !acc.paused && (
        <div className="mt-3 rounded-well bg-brand/10 px-3 py-2 text-xs text-brand">
          {acc.farmPausePending ? t(m.saindoHunt) : t(m.paradaCentro)}
        </div>
      )}

      {createPortal(
        <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
          <ConfirmDialog
            open={forfeitOpen}
            title={t(m.desistirTitulo)}
            busy={pause.busy}
            confirmLabel={t(m.sairAgora)}
            onCancel={() => setForfeitOpen(false)}
            onConfirm={() => void pause.setPaused(true, "forfeit").then(() => setForfeitOpen(false))}
            message={<p className="whitespace-pre-line">{t(m.desistirConfirm, { nick: acc.nick })}</p>}
          />
        </div>,
        document.body,
      )}

      {pause.error && <p className="mt-1.5 text-xs font-semibold text-danger" role="alert">{pause.error}</p>}
      {centerError && <p className="mt-1.5 text-xs font-semibold text-danger" role="alert">{centerError}</p>}

      <div className="mt-3 sm:mt-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: EASE }}
          >
            {mode === "resumo" ? <ResumoBody id={id} variant={cardStyle} /> : <SessaoBody id={id} />}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Boosts ativos na conta (XP, Loot, Captura, Shiny, VIP, Guild, Evento, Atrasados) */}
      <BoostsBar boosts={acc.boosts} />

      {/* Equipe: os 5 slots do jogo (vazios aparecem), ativo destacado, HP e nível. Sprite abre a ficha; ★ ativa; "Gerenciar" abre a aba Equipe. */}
      {acc.team && acc.team.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between text-xs text-mute">
            <span>
              {t(m.equipe)} <span className="tnum">{acc.team.length}/{TEAM_SIZE}</span>
            </span>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (!justDragged()) openDetail("equipe");
              }}
              className="font-medium text-brand hover:underline"
            >
              {t(m.gerenciar)}
            </button>
          </div>
          <ol className="grid grid-cols-5 gap-1">
            {teamSlots(acc.team).map((m, idx) => {
              if (!m)
                return (
                  <li key={`e${idx}`} className="grid min-h-[68px] place-items-center rounded-well border border-dashed border-line-strong text-[11px] font-medium text-mute" aria-label={t(msg.slotVazio, { n: idx + 1 })}>
                    {t(msg.vazio)}
                  </li>
                );
              const mpct = m.maxHp > 0 ? Math.max(0, Math.min(100, (m.hp / m.maxHp) * 100)) : 0;
              return (
                <li
                  key={m.id ?? idx}
                  className={`relative flex min-w-0 flex-col items-center rounded-well px-1 pb-1.5 pt-1 transition-colors ${
                    m.active ? "bg-brand/10 ring-1 ring-brand/50" : "bg-tile/60 hover:bg-tile"
                  }`}
                >
                  <button
                    type="button"
                    disabled={!m.id}
                    title={t(msg.membroTitle, { name: m.name, level: m.level, hp: fmtShort(m.hp), max: fmtShort(m.maxHp), pct: Math.round(mpct), ativo: m.active ? t(msg.ativoSuf) : "" })}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!justDragged() && m.id) openSheet({ kind: "own", account: accountNumber(id), id: m.id }, e.currentTarget);
                    }}
                    className="flex w-full min-w-0 flex-col items-center disabled:cursor-default"
                  >
                    <PokemonSprite looktype={m.looktype} species={m.speciesId} size={36} shiny={m.shiny} />
                    <span className={`mt-0.5 flex w-full items-center justify-center gap-0.5 text-[11px] font-medium leading-tight ${m.active ? "text-brand" : ""}`}>
                      <span className="truncate">{m.name}</span>
                      {m.shiny && <ShinyMark className="text-[9px]" />}
                    </span>
                    <span className="tnum text-[10px] leading-tight text-mute">{t(msg.nv)}{fmtShort(m.level)}</span>
                  </button>
                  <HpBar hp={m.hp} max={m.maxHp} className="mt-1 h-1 w-full" />
                  {m.active ? (
                    <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 rounded-full bg-brand px-1.5 text-[9px] font-bold leading-[14px] text-void">{t(msg.ativoSelo)}</span>
                  ) : (
                    m.id &&
                    acc.status === "online" && (
                      <button
                        type="button"
                        disabled={autoBusy === `active:${m.id}`}
                        title={t(msg.tornarAtivo, { name: m.name })}
                        aria-label={t(msg.ativar, { name: m.name })}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (justDragged() || autoBusy) return;
                          setAutoBusy(`active:${m.id}`);
                          void actions.setActivePokemon(id, m.id!).finally(() => setAutoBusy(null));
                        }}
                        className="mt-1.5 w-full rounded-md bg-surface px-1 py-0.5 text-[10px] font-semibold leading-tight text-fg transition-colors hover:bg-raised hover:text-brand disabled:opacity-50"
                      >
                        {t(msg.ativarCurto)}
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* Hunt (único lugar do card), modo de hunt e resumo das automações: os dois abrem a aba Automação. */}
      <footer className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line pt-2.5 text-xs text-mute sm:text-sm">
        <span className="flex min-w-0 flex-1 basis-48 items-center gap-1.5">
          <Crosshair className="size-3.5 shrink-0 sm:size-4" aria-hidden />
          <span className="truncate">
            Hunt <b className="font-medium text-fg">{acc.huntName ?? prettySlug(acc.hunt?.slug)}</b>
            {acc.hunt && (!acc.location || acc.location.inHunt) && <> · {fmtDuration(acc.hunt.minutes)}</>}
            {acc.hunt && acc.hunt.kills > 0 && (!acc.location || acc.location.inHunt) && <> · <span className="tnum">{t(m.abates, { n: fmtShort(acc.hunt.kills) })}</span></>}
            {acc.huntPending && <span className="ml-1.5 text-brand">{t(m.naFila, { name: acc.huntPending.name })}</span>}
          </span>
        </span>
        {acc.automation && (
          <span className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              title={t(m.modoTitle)}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (!justDragged()) openDetail("automacao");
              }}
              className={`inline-flex max-w-[11rem] items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors ${
                acc.control?.paused || huntModeOf(acc.automation) === "manual"
                  ? "bg-tile text-mute hover:bg-raised hover:text-fg"
                  : "bg-brand/10 text-brand hover:bg-brand/20"
              }`}
            >
              <span className="truncate">
                {huntModeLabel(acc.automation, acc.automation.huntSlug && acc.automation.huntSlug === acc.hunt?.slug ? acc.huntName : null)}
              </span>
            </button>
            <AutomationSummary auto={acc.automation} gatePaused={Boolean(acc.control?.paused)} onOpen={() => !justDragged() && openDetail("automacao")} />
          </span>
        )}
        {acc.captured && (
          <span className="tnum hidden sm:inline">
            {t(m.pokemons, { n: fmtShort(acc.captured.total) })}
            {acc.captured.shiny ? ` · ${acc.captured.shiny} shiny` : ""}
          </span>
        )}
      </footer>
        </>
      )}
      <LiveModal accId={id} open={liveOpen} onClose={closeLive} />
      <AccountDetailModal accId={id} open={detailOpen} onClose={closeDetail} onOpenLive={openLiveFromDetail} initialTab={detailTab} />
    </motion.article>
  );
}

// Cada card assina só a própria conta; memo evita re-render do pai.
export const AccountCard = memo(AccountCardImpl);
