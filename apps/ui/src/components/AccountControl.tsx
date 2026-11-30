import { Hand, Globe, Loader2, Monitor, Pause, Play } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { admin } from "@/lib/admin";
import { numId } from "@/lib/actions";
import { goToTab } from "@/lib/nav";
import { useAccount } from "@/lib/telemetry";
import { isDesktop } from "@/lib/transport";
import type { AccountControl } from "@/lib/types";
import { msgs, tr, useT, type StrMsg, type Translate } from "@/lib/i18n";

const m = msgs({
  erroInesperado: { pt: "Erro inesperado", en: "Unexpected error", es: "Error inesperado" },
  direto: { pt: "Direto", en: "Direct", es: "Directo" },
  navegador: { pt: "Navegador", en: "Browser", es: "Navegador" },
  pausadaJanela: {
    pt: "Automação pausada porque você mexeu na janela",
    en: "Automation paused because you used the window",
    es: "Automatización pausada porque usaste la ventana",
  },
  desativadaAte: {
    pt: "Automação desativada (o bot não age até você ativar)",
    en: "Automation off (the bot won't act until you turn it on)",
    es: "Automatización desactivada (el bot no actúa hasta que la actives)",
  },
  navClique: {
    pt: "Modo Navegador: clique para ver na aba Navegador",
    en: "Browser mode: click to view it in the Browser tab",
    es: "Modo Navegador: haz clic para verla en la pestaña Navegador",
  },
  navEmbutido: {
    pt: "Modo Navegador: o jogo roda no painel embutido do Tavern",
    en: "Browser mode: the game runs in Tavern's built-in panel",
    es: "Modo Navegador: el juego se ejecuta en el panel integrado de Tavern",
  },
  navFechado: {
    pt: "Modo Navegador: a janela do jogo ainda não está aberta",
    en: "Browser mode: the game window isn't open yet",
    es: "Modo Navegador: la ventana del juego aún no está abierta",
  },
  diretaTitle: {
    pt: "Conexão direta: o Tavern fala com o servidor do jogo sem abrir janela",
    en: "Direct connection: Tavern talks to the game server without opening a window",
    es: "Conexión directa: Tavern se comunica con el servidor del juego sin abrir ventana",
  },
  retomar: { pt: "Retomar automação", en: "Resume automation", es: "Reanudar automatización" },
  ativar: { pt: "Ativar automação", en: "Turn on automation", es: "Activar automatización" },
  pausar: { pt: "Pausar automação", en: "Pause automation", es: "Pausar automatización" },
  automacao: { pt: "Automação", en: "Automation", es: "Automatización" },
  erro: { pt: "Erro: {e}", en: "Error: {e}", es: "Error: {e}" },
  cliqueAtivar: { pt: "{r}. Clique para ativar.", en: "{r}. Click to turn it on.", es: "{r}. Haz clic para activarla." },
  pausaSo: {
    pt: "Pausa só as ações automáticas (captura, reposição, hunt…); a conta continua conectada",
    en: "Pauses only the automatic actions (catching, restocking, hunts…); the account stays connected",
    es: "Pausa solo las acciones automáticas (captura, reposición, hunt…); la cuenta sigue conectada",
  },
  labelDe: { pt: "{label} de {nick}", en: "{label} for {nick}", es: "{label} de {nick}" },
  emEspera: {
    pt: "{r}. Capturas, reposições e hunts automáticas estão em espera.",
    en: "{r}. Automatic catches, restocks and hunts are on hold.",
    es: "{r}. Las capturas, reposiciones y hunts automáticas están en espera.",
  },
  controle: { pt: "Controle da automação", en: "Automation control", es: "Control de la automatización" },
  pausada: { pt: "Pausada", en: "Paused", es: "Pausada" },
  desativada: { pt: "Desativada", en: "Off", es: "Desactivada" },
  ativa: { pt: "Automação ativa", en: "Automation on", es: "Automatización activa" },
  paraDiretoTitle: {
    pt: "Troca a conta para Conexão direta (mais leve, sem janela embutida)",
    en: "Switches the account to Direct connection (lighter, no built-in window)",
    es: "Cambia la cuenta a Conexión directa (más ligera, sin ventana integrada)",
  },
  paraDireto: { pt: "Mudar para Direto", en: "Switch to Direct", es: "Cambiar a Directo" },
  verNavTitle: { pt: "Abrir esta conta na aba Navegador", en: "Open this account in the Browser tab", es: "Abrir esta cuenta en la pestaña Navegador" },
  verNav: { pt: "Ver no Navegador", en: "View in Browser", es: "Ver en el Navegador" },
  paraNavTitle: {
    pt: "Troca a conta para o modo Navegador (painel embutido do jogo)",
    en: "Switches the account to Browser mode (built-in game panel)",
    es: "Cambia la cuenta al modo Navegador (panel integrado del juego)",
  },
  paraNav: { pt: "Mudar para Navegador", en: "Switch to Browser", es: "Cambiar a Navegador" },
  explica: {
    pt: "Pausar a automação segura só as ações automáticas (captura, reposição, hunt…); a conta continua conectada e os comandos manuais do painel funcionam.",
    en: "Pausing automation holds back only the automatic actions (catching, restocking, hunts…); the account stays connected and the dashboard's manual commands still work.",
    es: "Pausar la automatización detiene solo las acciones automáticas (captura, reposición, hunt…); la cuenta sigue conectada y los comandos manuales del panel funcionan.",
  },
  naoAberto: {
    pt: " O painel do jogo ainda não foi aberto na aba Navegador.",
    en: " The game panel hasn't been opened in the Browser tab yet.",
    es: " El panel del juego aún no se ha abierto en la pestaña Navegador.",
  },
});

const errMsg = (e: unknown) => (e instanceof Error ? e.message : tr(m.erroInesperado));

/** Rótulo do modo (mensagem: resolva com `t()` na hora de mostrar). */
export const MODE_LABEL: Record<AccountControl["mode"], StrMsg> = { direct: m.direto, browser: m.navegador };

export const pauseReasonText = (c: AccountControl, t: Translate = tr): string | null =>
  !c.paused ? null : c.reason === "user-input" ? t(m.pausadaJanela) : t(m.desativadaAte);

/** Selo do modo de conexão (Direto = protocolo do jogo; Navegador = janela embutida). */
export function ModeBadge({
  control,
  onClick,
}: {
  control?: AccountControl;
  onClick?: () => void;
}) {
  const t = useT();
  if (!control) return null;
  const browser = control.mode === "browser";
  const Icon = browser ? Monitor : Globe;
  const cls = `inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
    browser ? "bg-info/10 text-info" : "bg-tile text-mute"
  }`;
  const title = browser
    ? onClick
      ? t(m.navClique)
      : control.browserOpen
        ? t(m.navEmbutido)
        : t(m.navFechado)
    : t(m.diretaTitle);
  if (onClick) {
    return (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className={`${cls} transition-colors hover:bg-info/20`}
        title={title}
      >
        <Icon className="size-3 shrink-0" aria-hidden />
        {t(MODE_LABEL[control.mode])}
      </button>
    );
  }
  return (
    <span className={cls} title={title}>
      <Icon className="size-3 shrink-0" aria-hidden />
      {t(MODE_LABEL[control.mode])}
    </span>
  );
}

/** Pausar/retomar só a automação e alternar entre Navegador e Direto após o login. */
export function useAccountControl(accId: string) {
  const t = useT();
  const acc = useAccount(accId);
  const control = acc?.control;
  const controlRef = useRef(control);
  controlRef.current = control;
  const busyRef = useRef(false);
  const [busy, setBusy] = useState<"automation" | "browser" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (kind: "automation" | "browser", fn: () => Promise<unknown>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(kind);
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(errMsg(e));
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [],
  );

  const toggleAutomation = useCallback(
    () => run("automation", () => admin.setAutomationPaused(numId(accId), !controlRef.current?.paused)),
    [run, accId],
  );
  const openBrowser = useCallback(() => run("browser", () => admin.openBrowser(numId(accId))), [run, accId]);
  const switchMode = useCallback(
    (next: "direct" | "browser") => run("browser", () => admin.patch(numId(accId), { options: { mode: next } })),
    [run, accId],
  );
  const canUseBrowser = isDesktop() || Boolean(import.meta.env.VITE_MOCK);

  return {
    control,
    paused: Boolean(control?.paused),
    reasonText: control ? pauseReasonText(control, t) : null,
    busy,
    error,
    clearError: useCallback(() => setError(null), []),
    toggleAutomation,
    openBrowser,
    switchMode,
    canUseBrowser,
    canOpenBrowser: Boolean(control) && control!.mode === "direct" && isDesktop(),
  };
}

/** Botão compacto (card) para pausar/retomar a automação. Não renderiza sem `control`. */
export function AutomationGateButton({ accId, nick }: { accId: string; nick: string }) {
  const c = useAccountControl(accId);
  const t = useT();
  // Pausada, quem ativa é a faixa do card (motivo + botão): dois botões iguais no mesmo card confundiam.
  if (!c.control || c.control.paused) return null;
  const label = c.paused ? (c.control.reason === "user-input" ? t(m.retomar) : t(m.ativar)) : t(m.pausar);
  return (
    <button
      type="button"
      disabled={c.busy === "automation"}
      title={c.error ? t(m.erro, { e: c.error }) : c.paused ? t(m.cliqueAtivar, { r: c.reasonText }) : t(m.pausaSo)}
      aria-label={t(m.labelDe, { label, nick })}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        void c.toggleAutomation();
      }}
      className={`inline-flex min-h-7 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-medium leading-none sm:h-7 sm:flex-row sm:gap-1 sm:rounded-full sm:py-0 sm:text-xs transition-colors active:scale-95 disabled:opacity-50 ${
        c.paused ? "bg-brand/10 text-brand hover:bg-brand/20" : "text-mute hover:bg-raised hover:text-fg"
      }`}
    >
      {c.busy === "automation" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Hand className="size-3.5" aria-hidden />}
      <span>{c.paused ? (c.control.reason === "user-input" ? t(m.retomar) : t(m.ativar)) : t(m.automacao)}</span>
    </button>
  );
}

/** Faixa do card quando a automação está pausada: motivo + botão de ativar/retomar. */
export function AutomationPausedStrip({ accId }: { accId: string }) {
  const c = useAccountControl(accId);
  const t = useT();
  if (!c.control?.paused) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-well bg-brand/10 px-3 py-2 text-xs text-brand">
      <span className="min-w-0 flex-1 leading-snug">✋ {t(m.emEspera, { r: c.reasonText })}</span>
      <button
        type="button"
        disabled={c.busy === "automation"}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          void c.toggleAutomation();
        }}
        className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-fg transition-colors hover:bg-raised disabled:opacity-50"
      >
        <Play className="size-3" aria-hidden />
        {c.control.reason === "user-input" ? t(m.retomar) : t(m.ativar)}
      </button>
      {c.error && <span className="basis-full text-danger">{c.error}</span>}
    </div>
  );
}

/** Bloco completo do modal de detalhes: modo, pausa da automação e troca Direto ↔ Navegador. */
export function ControlPanel({ accId, onNavigate }: { accId: string; onNavigate?: () => void }) {
  const c = useAccountControl(accId);
  const t = useT();
  if (!c.control) return null;
  const { control } = c;
  return (
    <section className="space-y-2.5 rounded-well bg-tile px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-fg">{t(m.controle)}</h3>
          <ModeBadge control={control} />
          {control.paused ? (
            <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">
              {control.reason === "user-input" ? t(m.pausada) : t(m.desativada)}
            </span>
          ) : (
            <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">{t(m.ativa)}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={c.busy === "automation"}
            onClick={() => void c.toggleAutomation()}
            className={`btn px-2.5 py-1.5 text-xs ${control.paused ? "border-transparent bg-success/10 text-success hover:bg-success/15" : ""}`}
          >
            {c.busy === "automation" ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : control.paused ? (
              <Play className="size-3.5" aria-hidden />
            ) : (
              <Pause className="size-3.5" aria-hidden />
            )}
            {control.paused ? (control.reason === "user-input" ? t(m.retomar) : t(m.ativar)) : t(m.pausar)}
          </button>
          {control.mode === "browser" ? (
            <>
              <button
                type="button"
                disabled={c.busy === "browser"}
                onClick={() => void c.switchMode("direct")}
                className="btn px-2.5 py-1.5 text-xs"
                title={t(m.paraDiretoTitle)}
              >
                {c.busy === "browser" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Globe className="size-3.5" aria-hidden />}
                {t(m.paraDireto)}
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate?.();
                  goToTab("navegador", accId);
                }}
                className="btn px-2.5 py-1.5 text-xs"
                title={t(m.verNavTitle)}
              >
                <Monitor className="size-3.5" aria-hidden />
                {t(m.verNav)}
              </button>
            </>
          ) : (
            c.canUseBrowser && (
              <button
                type="button"
                disabled={c.busy === "browser"}
                onClick={() => void c.switchMode("browser")}
                className="btn px-2.5 py-1.5 text-xs"
                title={t(m.paraNavTitle)}
              >
                {c.busy === "browser" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Monitor className="size-3.5" aria-hidden />}
                {t(m.paraNav)}
              </button>
            )
          )}
        </div>
      </div>
      <p className="text-xs text-mute">
        {c.reasonText ? `${c.reasonText}. ` : ""}
        {t(m.explica)}
        {control.mode === "browser" && !control.browserOpen && t(m.naoAberto)}
      </p>
      {c.error && <p className="text-xs text-danger">{c.error}</p>}
    </section>
  );
}
