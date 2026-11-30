import { AnimatePresence, motion } from "framer-motion";
import {
  Crosshair,
  ExternalLink,
  HeartPulse,
  Pause,
  Play,
  Radio,
  Sword,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ItemSprite, PokemonSprite, ShinyMark } from "@/components/Sprites";
import { StatusPill } from "@/components/StatusPill";
import { AnimatedNumber } from "@/components/ui";
import { actions, type AccountLive, type LiveEvent, type LiveSlot } from "@/lib/actions";
import { connectPhase } from "@/lib/connecting";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { useAccount } from "@/lib/telemetry";
import { usePauseToggle } from "@/lib/usePauseToggle";
import { fmtDuration, fmtShort } from "@/lib/utils";
import { msgs, tr, useT, type StrMsg, type Translate } from "@/lib/i18n";
import { useEscape } from "@/lib/escape";
import { useScrollLock } from "@/lib/scrollLock";

const EASE = [0.22, 1, 0.36, 1] as const;

const m = msgs({
  agora: { pt: "agora", en: "now", es: "ahora" },
  emCombate: { pt: "Em combate", en: "In battle", es: "En combate" },
  derrotado: { pt: "Derrotado", en: "Defeated", es: "Derrotado" },
  capturado: { pt: "Capturado!", en: "Caught!", es: "¡Capturado!" },
  escapou: { pt: "Escapou", en: "Escaped", es: "Escapó" },
  estimada: {
    pt: "Espécie estimada da hunt atual (aguardando confirmação exata do servidor)",
    en: "Species estimated from the current hunt (waiting for exact confirmation from the server)",
    es: "Especie estimada de la hunt actual (esperando la confirmación exacta del servidor)",
  },
  nvCurto: { pt: "Nv.{n}", en: "Lv.{n}", es: "Nv.{n}" },
  selvagemN: { pt: "Selvagem #{n}", en: "Wild #{n}", es: "Salvaje #{n}" },
  selvagem: { pt: "Selvagem", en: "Wild", es: "Salvaje" },
  usou: { pt: " usou {move}", en: " used {move}", es: " usó {move}" },
  atacado: { pt: " atacado", en: " attacked", es: " atacado" },
  derrotou: { pt: "💀 Derrotou {target}{level}{extra}", en: "💀 Defeated {target}{level}{extra}", es: "💀 Derrotó a {target}{level}{extra}" },
  bola: { pt: "Bola", en: "Ball", es: "Ball" },
  capturou: { pt: "🎉 Capturou {target} com {ball}{ch}!", en: "🎉 Caught {target} with {ball}{ch}!", es: "🎉 ¡Capturó a {target} con {ball}{ch}!" },
  escapouDa: { pt: "💨 {target} escapou da {ball}{ch}", en: "💨 {target} escaped the {ball}{ch}", es: "💨 {target} escapó de la {ball}{ch}" },
  fugiu: { pt: "🏃 {target}{level} fugiu", en: "🏃 {target}{level} fled", es: "🏃 {target}{level} huyó" },
  entrouHunt: { pt: "🗺️ Entrou na hunt {name}", en: "🗺️ Entered the hunt {name}", es: "🗺️ Entró en la hunt {name}" },
  item: { pt: "item", en: "item", es: "objeto" },
  comprou: { pt: "🛒 Comprou {qty}× {name}{cost}", en: "🛒 Bought {qty}× {name}{cost}", es: "🛒 Compró {qty}× {name}{cost}" },
  erroComprar: { pt: "❌ Erro ao comprar {qty}× {name}{reason}", en: "❌ Error buying {qty}× {name}{reason}", es: "❌ Error al comprar {qty}× {name}{reason}" },
  outraPocao: { pt: "outra poção", en: "another potion", es: "otra poción" },
  fallbackPocao: {
    pt: "🧪 Fallback de poção: trocou para {name}{qty}",
    en: "🧪 Potion fallback: switched to {name}{qty}",
    es: "🧪 Poción de respaldo: cambió a {name}{qty}",
  },
  curado: {
    pt: "💖 Equipe curada pela Enfermeira Joy",
    en: "💖 Team healed by Nurse Joy",
    es: "💖 Equipo curado por la Enfermera Joy",
  },
  centroMorte: {
    pt: "🏥 Foi ao Centro Pokémon (Pokémon derrotado)",
    en: "🏥 Went to the Pokémon Center (Pokémon defeated)",
    es: "🏥 Fue al Centro Pokémon (Pokémon derrotado)",
  },
  centroDesist: {
    pt: "🏥 Foi ao Centro Pokémon (desistência do combate)",
    en: "🏥 Went to the Pokémon Center (forfeited the battle)",
    es: "🏥 Fue al Centro Pokémon (abandonó el combate)",
  },
  centroVitoria: {
    pt: "🏥 Retornou ao Centro Pokémon após vitória",
    en: "🏥 Returned to the Pokémon Center after a win",
    es: "🏥 Regresó al Centro Pokémon tras la victoria",
  },
  centroManual: {
    pt: "🏥 Enviado ao Centro Pokémon pelo painel",
    en: "🏥 Sent to the Pokémon Center from the dashboard",
    es: "🏥 Enviado al Centro Pokémon desde el panel",
  },
  centroAuto: {
    pt: "🏥 Auto-Centro de emergência ({name} com {pct}% HP)",
    en: "🏥 Emergency auto-Center ({name} at {pct}% HP)",
    es: "🏥 Auto-Centro de emergencia ({name} con {pct}% HP)",
  },
  erroBatalha: { pt: "Erro ao carregar a batalha", en: "Error loading the battle", es: "Error al cargar la batalla" },
  erroCentro: {
    pt: "Não foi possível ir ao Centro Pokémon",
    en: "Couldn't go to the Pokémon Center",
    es: "No se pudo ir al Centro Pokémon",
  },
  batalhaDe: { pt: "Batalha — {nick}", en: "Battle — {nick}", es: "Batalla — {nick}" },
  batalha: { pt: "Batalha", en: "Battle", es: "Batalla" },
  aoVivo: { pt: "Ao vivo", en: "Live", es: "En vivo" },
  pausada: { pt: "Pausada", en: "Paused", es: "Pausada" },
  offline: { pt: "Offline", en: "Offline", es: "Desconectada" },
  noCentro: {
    pt: "🏥 No Centro Pokémon (seguro, fora de combate)",
    en: "🏥 At the Pokémon Center (safe, out of battle)",
    es: "🏥 En el Centro Pokémon (seguro, fuera de combate)",
  },
  local: {
    pt: (v: { label: ReactNode }) => <>Local: <b className="text-fg">{v.label}</b></>,
    en: (v: { label: ReactNode }) => <>Location: <b className="text-fg">{v.label}</b></>,
    es: (v: { label: ReactNode }) => <>Lugar: <b className="text-fg">{v.label}</b></>,
  },
  hunt: {
    pt: (v: { name: ReactNode }) => <>Hunt <b className="text-fg">{v.name}</b></>,
    en: (v: { name: ReactNode }) => <>Hunt <b className="text-fg">{v.name}</b></>,
    es: (v: { name: ReactNode }) => <>Hunt <b className="text-fg">{v.name}</b></>,
  },
  abates: { pt: " · {n} abates", en: " · {n} kills", es: " · {n} derrotas" },
  aguardandoHunt: { pt: "Aguardando dados da hunt…", en: "Waiting for hunt data…", es: "Esperando datos de la hunt…" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  aguardeTrava: {
    pt: "Aguarde a trava de combate acabar para ir ao Centro Pokémon",
    en: "Wait for the battle lock to end before going to the Pokémon Center",
    es: "Espera a que termine el bloqueo de combate para ir al Centro Pokémon",
  },
  enviarCentro: {
    pt: "Enviar esta conta ao Centro Pokémon para curar",
    en: "Send this account to the Pokémon Center to heal",
    es: "Enviar esta cuenta al Centro Pokémon para curarse",
  },
  indo: { pt: "Indo…", en: "Going…", es: "Yendo…" },
  centro: { pt: "Centro", en: "Center", es: "Centro" },
  aguarde: { pt: "Aguarde…", en: "Please wait…", es: "Espera…" },
  retomar: { pt: "Retomar", en: "Resume", es: "Reanudar" },
  pausar: { pt: "Pausar", en: "Pause", es: "Pausar" },
  pausarAbrirTitle: {
    pt: "Pausa esta conta no manager (evitando desconexão 4001) e abre pokeidle.io/app em uma nova aba",
    en: "Pauses this account in the manager (avoiding a 4001 disconnect) and opens pokeidle.io/app in a new tab",
    es: "Pausa esta cuenta en el manager (evitando la desconexión 4001) y abre pokeidle.io/app en una pestaña nueva",
  },
  pausarAbrir: { pt: "Pausar e abrir jogo", en: "Pause and open game", es: "Pausar y abrir juego" },
  pausarAbrirCurto: { pt: "Pausar e abrir", en: "Pause & open", es: "Pausar y abrir" },
  abrirJogo: { pt: "Abrir jogo", en: "Open game", es: "Abrir juego" },
  centroTrava: { pt: "Centro ({n}s)", en: "Center ({n}s)", es: "Centro ({n}s)" },
  offlineVazio: {
    pt: "Conta offline — sem batalha ao vivo.",
    en: "Account offline — no live battle.",
    es: "Cuenta desconectada — sin batalla en vivo.",
  },
  esperaVazio: {
    pt: "Conta em espera — sem batalha ao vivo.",
    en: "Account waiting — no live battle.",
    es: "Cuenta en espera — sin batalla en vivo.",
  },
  pausadaVazio: {
    pt: <>Conta pausada — sem batalha ao vivo. Clique em <b>Retomar</b> para acompanhar novamente.</>,
    en: <>Account paused — no live battle. Click <b>Resume</b> to watch again.</>,
    es: <>Cuenta pausada — sin batalla en vivo. Haz clic en <b>Reanudar</b> para verla de nuevo.</>,
  },
  offlineFeed: {
    pt: "Sem eventos ao vivo enquanto a conta não estiver online.",
    en: "No live events while the account isn't online.",
    es: "Sin eventos en vivo mientras la cuenta no esté en línea.",
  },
  ultimaSessao: { pt: "Última sessão", en: "Last session", es: "Última sesión" },
  pausadaManual: {
    pt: (
      <>
        Conta pausada manualmente. O bot não vai reconectar sozinho — você pode abrir{" "}
        <b>pokeidle.io/app</b> no navegador sem tomar <b>4001 (login externo)</b>.
      </>
    ),
    en: (
      <>
        Account paused manually. The bot won't reconnect on its own — you can open{" "}
        <b>pokeidle.io/app</b> in your browser without getting <b>4001 (external login)</b>.
      </>
    ),
    es: (
      <>
        Cuenta pausada manualmente. El bot no se reconectará solo — puedes abrir{" "}
        <b>pokeidle.io/app</b> en el navegador sin recibir <b>4001 (inicio de sesión externo)</b>.
      </>
    ),
  },
  seuPokemon: { pt: "Seu Pokémon", en: "Your Pokémon", es: "Tu Pokémon" },
  combateS: { pt: "Combate {n}s", en: "Battle {n}s", es: "Combate {n}s" },
  pokemonNv: { pt: "Pokémon Nv. {n}", en: "Pokémon Lv. {n}", es: "Pokémon Nv. {n}" },
  semPokemon: { pt: "Sem Pokémon ativo", en: "No active Pokémon", es: "Sin Pokémon activo" },
  treinNv: { pt: " · Trein. Nv. {n}", en: " · Trainer Lv. {n}", es: " · Entren. Nv. {n}" },
  ouroH: { pt: "Gold/h", en: "Gold/h", es: "Oro/h" },
  campo: { pt: "Campo de batalha", en: "Battlefield", es: "Campo de batalla" },
  atualiza: {
    pt: "Atualiza a cada 1s sem desconectar o bot",
    en: "Updates every 1s without disconnecting the bot",
    es: "Se actualiza cada 1 s sin desconectar el bot",
  },
  pausadaRetomar: {
    pt: <>Conta pausada. Clique em <b>Retomar bot</b> para acompanhar as batalhas ao vivo novamente.</>,
    en: <>Account paused. Click <b>Resume bot</b> to follow the battles live again.</>,
    es: <>Cuenta pausada. Haz clic en <b>Reanudar bot</b> para seguir las batallas en vivo de nuevo.</>,
  },
  aguardandoFrame: {
    pt: (
      <>
        Aguardando o próximo frame de combate do servidor…
        <br />
        Assim que o Pokémon atacar ou derrotar um selvagem, os alvos aparecem aqui em tempo real.
      </>
    ),
    en: (
      <>
        Waiting for the next battle frame from the server…
        <br />
        As soon as your Pokémon attacks or defeats a wild one, the targets show up here in real time.
      </>
    ),
    es: (
      <>
        Esperando el próximo frame de combate del servidor…
        <br />
        En cuanto el Pokémon ataque o derrote a uno salvaje, los objetivos aparecen aquí en tiempo real.
      </>
    ),
  },
  spawns: { pt: "Spawns da hunt", en: "Hunt spawns", es: "Spawns de la hunt" },
  feed: { pt: "Feed em tempo real", en: "Real-time feed", es: "Feed en tiempo real" },
  eventos: { pt: "{n} eventos recentes", en: "{n} recent events", es: "{n} eventos recientes" },
  nenhumEvento: {
    pt: "Nenhum evento registrado ainda nesta sessão.",
    en: "No events recorded yet this session.",
    es: "Aún no hay eventos registrados en esta sesión.",
  },
});

function hpColor(pct: number) {
  return pct > 50 ? "#5fd6a4" : pct > 20 ? "#ffc857" : "#ff7a59";
}

function fmtAgo(tsMs: number, nowMs: number, t: Translate) {
  const s = Math.max(0, Math.floor((nowMs - tsMs) / 1000));
  if (s < 2) return t(m.agora);
  if (s < 60) return `${s}s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h`;
}

const SLOT_BADGE: Record<string, { label: StrMsg; cls: string }> = {
  fighting: { label: m.emCombate, cls: "bg-success/10 text-success" },
  corpse: { label: m.derrotado, cls: "bg-raised text-mute" },
  caught: { label: m.capturado, cls: "bg-brand/10 text-brand" },
  escaped: { label: m.escapou, cls: "bg-danger/10 text-danger" },
};

const BALL_LABELS: Record<number, string> = {
  1: "Poké Ball",
  2: "Great Ball",
  3: "Super Ball",
  4: "Ultra Ball",
  5: "Beast Ball",
};

function WildSlotCard({ slot }: { slot: LiveSlot }) {
  const t = useT();
  const badge = SLOT_BADGE[slot.state] ?? SLOT_BADGE.fighting;
  const hasHp = slot.hp != null && slot.maxHp != null && slot.maxHp > 0;
  const pct = hasHp ? Math.max(0, Math.min(100, (slot.hp! / slot.maxHp!) * 100)) : slot.state === "fighting" ? 100 : 0;

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{
        opacity: slot.state === "corpse" || slot.state === "escaped" ? 0.72 : 1,
        scale: 1,
      }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ duration: 0.2 }}
      className={`rounded-lg p-2.5 ${
        slot.shiny ? "bg-[#b66bff]/10" : slot.state === "caught" ? "bg-success/10" : "bg-tile"
      }`}
    >
      <div className="flex items-center gap-2.5">
        <div className="relative flex size-12 shrink-0 items-center justify-center rounded-lg bg-void/60">
          <PokemonSprite looktype={slot.looktype} species={slot.pokeId} size={44} shiny={slot.shiny} />
          <span className="tnum absolute -left-1 -top-1 rounded-full bg-void px-1.5 text-[10px] font-semibold text-mute">
            #{slot.slot}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1 font-semibold leading-tight">
              <span
                className="break-words text-sm"
                title={
                  slot.inferred
                    ? t(m.estimada)
                    : undefined
                }
              >
                {slot.inferred ? `~${slot.name}` : slot.name}
              </span>
              {slot.shiny && <ShinyMark />}
              {slot.level != null && (
                <span className="tnum shrink-0 text-xs font-medium text-mute">{t(m.nvCurto, { n: slot.level })}</span>
              )}
            </div>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>
              {t(badge.label)}
            </span>
          </div>

          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-void">
              <motion.div
                className="h-full rounded-full"
                animate={{ width: `${pct}%`, backgroundColor: hpColor(pct) }}
                transition={{ duration: 0.35, ease: EASE }}
              />
            </div>
            {hasHp && (
              <span className="tnum shrink-0 text-[11px] font-semibold text-mute">
                {fmtShort(slot.hp!)}/{fmtShort(slot.maxHp!)}
              </span>
            )}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-mute">
            {slot.lastMove && (
              <span>
                <b className="font-medium text-fg">{slot.lastMove}</b>
                {slot.lastDamage != null && slot.lastDamage > 0 && (
                  <span className="tnum ml-1 font-semibold text-danger">-{fmtShort(slot.lastDamage)}</span>
                )}
              </span>
            )}
            {slot.ballName && (
              <span className={slot.state === "caught" ? "font-medium text-brand" : "text-mute"}>
                {slot.ballName}
                {slot.chance != null ? ` (${slot.chance}%)` : ""}
              </span>
            )}
            {slot.xp != null && slot.xp > 0 && <span className="tnum text-success">+{fmtShort(slot.xp)} XP</span>}
            {slot.gold != null && slot.gold > 0 && <span className="tnum text-coin">+{fmtShort(slot.gold)}g</span>}
            {slot.drops.length > 0 && (
              <span className="truncate font-medium text-fg">
                🎁 {slot.drops.map((d) => (d.qty > 1 ? `${d.qty}× ${d.name}` : d.name)).join(", ")}
              </span>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function formatLiveEvent(ev: LiveEvent, t: Translate): string {
  const target = ev.name || (ev.slot != null ? t(m.selvagemN, { n: ev.slot }) : t(m.selvagem));
  const shinyTag = ev.shiny ? "✨ " : "";
  switch (ev.kind) {
    case "attack": {
      const move = ev.move ? t(m.usou, { move: ev.move }) : t(m.atacado);
      const dmg = ev.damage != null ? ` (-${fmtShort(ev.damage)})` : "";
      const hp = ev.hp != null ? ` · HP ${fmtShort(ev.hp)}` : "";
      return `⚔️ ${shinyTag}${target}${move}${dmg}${hp}`;
    }
    case "kill": {
      const parts: string[] = [];
      if (ev.xp) parts.push(`+${fmtShort(ev.xp)} XP`);
      if (ev.gold) parts.push(`+${fmtShort(ev.gold)}g`);
      if (ev.drops && ev.drops.length > 0) {
        parts.push(`🎁 ${ev.drops.map((d) => (d.qty > 1 ? `${d.qty}× ${d.name}` : d.name)).join(", ")}`);
      }
      return t(m.derrotou, {
        target: `${shinyTag}${target}`,
        level: ev.level ? ` ${t(m.nvCurto, { n: ev.level })}` : "",
        extra: parts.length ? ` (${parts.join(" · ")})` : "",
      });
    }
    case "ball": {
      const bname = (ev.ballId != null && BALL_LABELS[ev.ballId]) || t(m.bola);
      const ch = ev.chance != null ? ` · ${ev.chance}%` : "";
      return ev.caught
        ? t(m.capturou, { target: `${shinyTag}${target}`, ball: bname, ch })
        : t(m.escapouDa, { target: `${shinyTag}${target}`, ball: bname, ch });
    }
    case "flee":
      return t(m.fugiu, { target: `${shinyTag}${target}`, level: ev.level ? ` ${t(m.nvCurto, { n: ev.level })}` : "" });
    case "hunt":
      return t(m.entrouHunt, { name: ev.name || ev.slug || "?" });
    case "buy":
      return t(m.comprou, { qty: ev.qty ?? 1, name: ev.name || t(m.item), cost: ev.cost ? ` (${fmtShort(ev.cost)}g)` : "" });
    case "buy_error":
      return t(m.erroComprar, { qty: ev.qty ?? 1, name: ev.name || t(m.item), reason: ev.reason ? ` — ${ev.reason}` : "" });
    case "potion":
      return t(m.fallbackPocao, { name: ev.name || t(m.outraPocao), qty: ev.qty ? ` (×${fmtShort(ev.qty)})` : "" });
    case "center":
      if (ev.reason === "morte") return t(m.centroMorte);
      if (ev.reason === "desistencia") return t(m.centroDesist);
      if (ev.reason === "vitoria") return t(m.centroVitoria);
      return ev.manual
        ? t(m.centroManual)
        : t(m.centroAuto, { name: ev.name || "Pokémon", pct: ev.hpPct ?? "?" });
    case "healed":
      return t(m.curado);
    default:
      return `${ev.kind}: ${target}`;
  }
}

function eventTone(ev: LiveEvent) {
  if (ev.shiny) return "bg-[#b66bff]/10 text-[#c89bff]";
  switch (ev.kind) {
    case "ball":
      return ev.caught ? "bg-success/10 text-success" : "text-mute";
    case "kill":
      return "text-fg";
    case "buy_error":
      return "bg-danger/10 text-danger";
    case "buy":
    case "potion":
    case "center":
      return "text-info";
    case "healed":
      return "bg-success/10 text-success";
    case "hunt":
      return "text-brand";
    default:
      return "text-mute";
  }
}

export function LiveModal({ accId, open, onClose }: { accId: string; open: boolean; onClose: () => void }) {
  useHideDeckViews(open);
  useScrollLock(open);
  const t = useT();
  const acc = useAccount(accId);
  const [live, setLive] = useState<AccountLive | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pause = usePauseToggle(accId);
  const pauseBusy = pause.busy;
  const [centerBusy, setCenterBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const inFlight = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const isPaused = Boolean(acc?.paused ?? live?.paused);
  const isOnline = acc?.status === "online" && !isPaused;
  const phase = connectPhase(acc);

  const fetchLive = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const data = await actions.live(accId);
      setLive(data);
      setError(null);
      setNowMs(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : tr(m.erroBatalha));
    } finally {
      inFlight.current = false;
    }
  }, [accId]);

  useEffect(() => {
    if (!open || !isOnline) return;
    void fetchLive();
    const timer = window.setInterval(() => void fetchLive(), 800);
    return () => window.clearInterval(timer);
  }, [open, isOnline, fetchLive]);
  useEscape(() => onCloseRef.current(), open);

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

  const sendToCenter = async (force?: "rope" | "forfeit") => {
    setCenterBusy(true);
    setError(null);
    try {
      await actions.goCenter(accId, force);
      await fetchLive();
    } catch (e) {
      setError(e instanceof Error ? e.message : t(m.erroCentro));
    } finally {
      setCenterBusy(false);
    }
  };

  // Mesmo Pausar/Retomar do card e dos detalhes (inclui recalcular o Auto-Hunt antes de retomar).
  const togglePause = async () => {
    if (await pause.setPaused(!isPaused)) await fetchLive();
  };

  const pauseAndOpenGame = async () => {
    if (!isPaused) {
      if (!(await pause.setPaused(true))) return;
    }
    window.open("https://pokeidle.io/app", "_blank", "noopener,noreferrer");
  };

  if (typeof document === "undefined") return null;

  const pk = isOnline ? (live?.pokemon ?? acc?.pokemon ?? null) : (acc?.pokemon ?? null);
  const pkHpPct = pk && pk.maxHp > 0 ? Math.max(0, Math.min(100, (pk.hp / pk.maxHp) * 100)) : 0;
  const visibleSlots = isOnline ? (live?.slots ?? []) : [];
  const visibleEvents = isOnline ? (live?.events ?? []) : [];
  const combatLockSec = isOnline && live && live.combatLockMs > 0 ? Math.ceil(live.combatLockMs / 1000) : 0;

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
            aria-label={t(m.batalhaDe, { nick: acc?.nick ?? live?.nick ?? accId })}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{
              opacity: 0,
              y: 10,
              scale: 0.97,
              transition: { duration: 0.15 },
            }}
            transition={{ duration: 0.24, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={trapFocus}
            className="dialog flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden outline-none sm:max-h-[calc(100dvh-5rem)]"
          >
            {/* Topo do modal */}
            <div className="border-b border-line px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="mb-0.5 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-mute">
                    <Sword className="size-3" aria-hidden />
                    {t(m.batalha)}
                  </p>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h2 className="min-w-0 truncate font-display text-lg font-bold leading-tight sm:text-xl">
                      {acc?.nick ?? live?.nick ?? accId}
                      {acc?.map && (
                        <span className="ml-2 font-sans text-xs font-medium text-mute">{acc.map.label}</span>
                      )}
                    </h2>
                    {isOnline ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-danger/10 px-2 py-0.5 text-xs font-medium text-danger">
                        <Radio className="size-3.5 animate-pulse" aria-hidden />
                        {t(m.aoVivo)}
                      </span>
                    ) : acc ? (
                      <StatusPill status={phase ? "connecting" : acc.status} paused={isPaused} state={acc.state} reason={acc.lastReason} />
                    ) : (
                      <StatusPill status="offline" />
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-mute sm:text-sm">
                    {!isOnline ? (
                      isPaused ? (
                        t(m.pausada)
                      ) : acc?.status === "paused_cooldown" ? (
                        acc.lastReason || t(m.esperaVazio)
                      ) : (
                        t(m.offlineVazio)
                      )
                    ) : (live?.location ?? acc?.location)?.inCenter ? (
                      <span className="font-medium text-success">{t(m.noCentro)}</span>
                    ) : (live?.location ?? acc?.location) && !(live?.location ?? acc?.location)?.inHunt ? (
                      t(m.local, { label: (live?.location ?? acc?.location)?.label })
                    ) : live?.hunt ? (
                      <>
                        {t(m.hunt, { name: live.hunt.name })}
                        {live.hunt.kills > 0 && t(m.abates, { n: fmtShort(live.hunt.kills) })}
                        {live.hunt.minutes > 0 && <> · {fmtDuration(live.hunt.minutes)}</>}
                      </>
                    ) : (
                      t(m.aguardandoHunt)
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t(m.fechar)}
                  className="-mr-1.5 -mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-mute transition-colors hover:bg-raised hover:text-fg"
                >
                  <X className="size-[18px]" aria-hidden />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {isOnline && !(live?.location ?? acc?.location)?.inCenter && (
                  <button
                    type="button"
                    onClick={() => void sendToCenter()}
                    disabled={centerBusy || combatLockSec > 0}
                    title={combatLockSec > 0 ? t(m.aguardeTrava) : t(m.enviarCentro)}
                    className="btn"
                  >
                    <HeartPulse className="size-3.5 text-danger" aria-hidden />
                    <span>{centerBusy ? t(m.indo) : combatLockSec > 0 ? t(m.centroTrava, { n: combatLockSec }) : t(m.centro)}</span>
                  </button>
                )}
                <button type="button" onClick={() => void togglePause()} disabled={pauseBusy} className="btn">
                  {isPaused ? (
                    <Play className="size-3.5 text-success" aria-hidden />
                  ) : (
                    <Pause className="size-3.5 text-brand" aria-hidden />
                  )}
                  {pauseBusy ? t(m.aguarde) : isPaused ? t(m.retomar) : t(m.pausar)}
                </button>
                <button
                  type="button"
                  onClick={() => void pauseAndOpenGame()}
                  disabled={pauseBusy}
                  title={t(m.pausarAbrirTitle)}
                  className="btn"
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                  {isPaused ? (
                    <span>{t(m.abrirJogo)}</span>
                  ) : (
                    <>
                      <span className="hidden sm:inline">{t(m.pausarAbrir)}</span>
                      <span className="sm:hidden">{t(m.pausarAbrirCurto)}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Corpo rolável */}
            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
              {(error || pause.error) && (
                <div className="rounded-lg bg-danger/10 px-3 py-2 text-xs font-medium text-danger sm:text-sm">
                  {pause.error ?? error}
                </div>
              )}

              {isPaused && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand/10 px-3.5 py-2.5 text-xs text-fg sm:text-sm">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="size-4 shrink-0 text-brand" aria-hidden />
                    <span>{t(m.pausadaManual)}</span>
                  </div>
                </div>
              )}

              {/* Arena de Batalha: Seu Pokémon vs Selvagens */}
              <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
                {/* Seu Pokémon Ativo */}
                <section className="rounded-lg bg-tile p-4">
                  <div className="mb-3 flex items-center justify-between text-sm font-semibold text-fg">
                    <span>{t(m.seuPokemon)}</span>
                    {combatLockSec > 0 && (
                      <span className="tnum rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">
                        {t(m.combateS, { n: combatLockSec })}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex size-16 shrink-0 items-center justify-center rounded-full bg-void/60">
                      <PokemonSprite looktype={pk?.looktype} size={54} shiny={pk?.shiny} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 font-semibold leading-tight">
                        <span className="truncate text-base">{pk?.name ?? "—"}</span>
                        {pk?.shiny && <ShinyMark />}
                      </div>
                      <div className="tnum mt-0.5 text-xs text-mute">
                        {pk?.level != null ? t(m.pokemonNv, { n: fmtShort(pk.level) }) : t(m.semPokemon)}
                        {acc && t(m.treinNv, { n: fmtShort(acc.level) })}
                      </div>
                    </div>
                  </div>

                  {/* Barra de HP */}
                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-medium text-mute">HP</span>
                      <span className="tnum font-semibold">
                        {pk ? `${fmtShort(pk.hp)} / ${fmtShort(pk.maxHp)}` : "—"}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-void">
                      <motion.div
                        className="h-full rounded-full"
                        animate={{
                          width: `${pkHpPct}%`,
                          backgroundColor: hpColor(pkHpPct),
                        }}
                        transition={{ duration: 0.4, ease: EASE }}
                      />
                    </div>
                  </div>

                  {/* Equipados e taxas */}
                  {acc && (
                    <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-line pt-3.5 text-xs">
                      <div className="flex items-center gap-1.5">
                        <ItemSprite icon={acc.equipped?.potion?.icon} size={20} alt="" />
                        <span className="tnum truncate font-semibold">
                          ×{fmtShort(acc.equipped?.potion?.qty ?? acc.potions)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <ItemSprite icon={acc.equipped?.ball?.icon} size={20} alt="" />
                        <span className="tnum truncate font-semibold">
                          ×{fmtShort(acc.equipped?.ball?.qty ?? acc.balls)}
                        </span>
                      </div>
                      {!isOnline && (
                        <div className="col-span-2 text-[11px] font-medium text-mute">{t(m.ultimaSessao)}</div>
                      )}
                      <div className={!isOnline ? "opacity-75" : ""}>
                        <div className="text-[11px] text-mute">XP/h</div>
                        <div className={`tnum font-display text-sm font-bold ${isOnline ? "text-success" : "text-mute"}`}>
                          +<AnimatedNumber value={acc.xpPerHour} />
                        </div>
                      </div>
                      <div className={!isOnline ? "opacity-75" : ""}>
                        <div className="text-[11px] text-mute">{t(m.ouroH)}</div>
                        <div className={`tnum font-display text-sm font-bold ${isOnline ? "text-coin" : "text-mute"}`}>
                          +<AnimatedNumber value={acc.goldPerHour} />
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Campo de Batalha (Selvagens) */}
                <section className="min-w-0">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                      <Swords className="size-4 text-mute" aria-hidden />
                      <span>
                        {t(m.campo)}{isOnline && <span className="font-normal text-mute"> ({visibleSlots.length})</span>}
                      </span>
                    </div>
                    {isOnline && <span className="text-xs text-mute">{t(m.atualiza)}</span>}
                  </div>

                  {visibleSlots.length > 0 ? (
                    <div className={`grid gap-2 ${visibleSlots.length === 1 ? "" : "sm:grid-cols-2"}`}>
                      <AnimatePresence initial={false}>
                        {visibleSlots.map((s) => (
                          <WildSlotCard key={s.slot} slot={s} />
                        ))}
                      </AnimatePresence>
                    </div>
                  ) : (
                    <div className="flex min-h-[152px] flex-col items-center justify-center rounded-lg border border-dashed border-line-strong px-4 py-6 text-center text-xs text-mute">
                      <Sparkles className="mb-1.5 size-5 text-mute" aria-hidden />
                      {isPaused ? (
                        <p>{t(m.pausadaVazio)}</p>
                      ) : !isOnline && acc?.status === "paused_cooldown" ? (
                        <p>{t(m.esperaVazio)}</p>
                      ) : !isOnline ? (
                        <p>{t(m.offlineVazio)}</p>
                      ) : (
                        <p>{t(m.aguardandoFrame)}</p>
                      )}
                    </div>
                  )}

                  {/* Spawns da Hunt */}
                  {isOnline && live?.hunt && live.hunt.species.length > 0 && (
                    <div className="mt-4 border-t border-line pt-3.5">
                      <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-fg">
                        <Crosshair className="size-4 text-mute" aria-hidden />
                        <span>
                          {t(m.spawns)} <span className="font-normal text-mute">({live.hunt.name})</span>
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {live.hunt.species.map((sp) => (
                          <span
                            key={sp.pokeId}
                            className="inline-flex items-center gap-1 rounded-full bg-tile py-0.5 pl-1 pr-2 text-xs font-medium"
                          >
                            <PokemonSprite looktype={sp.looktype} species={sp.pokeId} size={20} />
                            <span>{sp.name}</span>
                            {sp.points > 0 && <span className="tnum text-[10px] text-mute">×{sp.points}</span>}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              </div>

              {/* Feed de Combate em Tempo Real */}
              <section className="border-t border-line pt-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-sm font-semibold text-fg">{t(m.feed)}</span>
                  <span className="tnum text-xs text-mute">{t(m.eventos, { n: visibleEvents.length })}</span>
                </div>
                {visibleEvents.length > 0 ? (
                  <ul className="max-h-52 space-y-0.5 overflow-y-auto pr-1 text-xs">
                    {visibleEvents.map((ev, i) => (
                      <li
                        key={ev.id ?? `${ev.ts}-${i}`}
                        className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 ${eventTone(ev)}`}
                      >
                        <span className="min-w-0 truncate font-medium">{formatLiveEvent(ev, t)}</span>
                        <span className="tnum shrink-0 text-[10px] opacity-75">{fmtAgo(ev.ts, nowMs, t)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-3 text-center text-xs text-mute">{isOnline ? t(m.nenhumEvento) : t(m.offlineFeed)}</p>
                )}
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
