import type { AccountStatus } from "@/lib/types";
import { msgs, useT, type StrMsg, type Translate } from "@/lib/i18n";

const m = msgs({
  agora: { pt: "agora há pouco", en: "just now", es: "hace un momento" },
  haMin: { pt: "há {n} min", en: "{n} min ago", es: "hace {n} min" },
  haH: { pt: "há {n} h", en: "{n} h ago", es: "hace {n} h" },
  haDias: { pt: "há {n} dias", en: "{n} days ago", es: "hace {n} días" },
  tip: {
    pt: "Últimos dados salvos{when}. A conta está conectando; os números ao vivo aparecem sozinhos.",
    en: "Last saved data{when}. The account is connecting; live numbers will show up on their own.",
    es: "Últimos datos guardados{when}. La cuenta se está conectando; los números en vivo aparecerán solos.",
  },
  salvos: { pt: "Dados salvos", en: "Saved data", es: "Datos guardados" },
});

const MAP: Record<AccountStatus, { label: StrMsg; box: string; dot: string; pulse: boolean }> = {
  online: { label: { pt: "Conectado", en: "Connected", es: "Conectado" }, box: "sm:bg-success/10 text-success", dot: "bg-success", pulse: true },
  paused_cooldown: { label: { pt: "Pausado", en: "Paused", es: "Pausado" }, box: "sm:bg-warning/10 text-warning", dot: "bg-warning", pulse: false },
  blocked: { label: { pt: "Ação necessária", en: "Action needed", es: "Acción necesaria" }, box: "sm:bg-danger/10 text-danger", dot: "bg-danger", pulse: true },
  offline: { label: { pt: "Offline", en: "Offline", es: "Sin conexión" }, box: "sm:bg-danger/10 text-danger", dot: "bg-danger", pulse: false },
};

/** Celular: só a bolinha colorida. Desktop (sm+): selo com texto. */
export function StatusPill({ status }: { status: AccountStatus }) {
  const t = useT();
  const s = MAP[status];
  const label = t(s.label);
  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex shrink-0 items-center gap-2 text-xs font-semibold transition-colors duration-300 sm:whitespace-nowrap sm:rounded-full sm:px-2.5 sm:py-1 ${s.box}`}
    >
      <span className={`size-3 rounded-full sm:size-2 ${s.dot} ${s.pulse ? "animate-pulseDot" : ""}`} />
      <span className="hidden sm:inline">{label}</span>
    </span>
  );
}

const ago = (ms: number, t: Translate) => {
  const min = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (min < 1) return t(m.agora);
  if (min < 60) return t(m.haMin, { n: min });
  const h = Math.round(min / 60);
  return h < 48 ? t(m.haH, { n: h }) : t(m.haDias, { n: Math.round(h / 24) });
};

/** Avisa que os números são os últimos salvos (a conta ainda está conectando), não os ao vivo. */
export function StaleChip({ at, className = "" }: { at?: number; className?: string }) {
  const t = useT();
  const when = at ? ago(at, t) : "";
  const tip = t(m.tip, { when: when ? ` (${when})` : "" });
  return (
    <span
      title={tip}
      aria-label={tip}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-tile px-2 py-0.5 text-[11px] font-medium text-mute ${className}`}
    >
      <span className="size-1.5 animate-pulse rounded-full bg-mute" aria-hidden />
      {t(m.salvos)}{when ? ` · ${when}` : ""}
    </span>
  );
}
