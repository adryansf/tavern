import { AnimatePresence } from "framer-motion";
import { Bell, Bot, CheckCircle2, ChevronLeft, ChevronRight, Globe, Monitor, Plus, ShieldCheck, SlidersHorizontal, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { AccountDetailModal } from "@/components/AccountDetailModal";
import { AddAccountDialog } from "@/components/GameSettingsView";
import { LiveModal } from "@/components/LiveModal";
import { Modal, Notice } from "@/components/SettingsView";
import { closeOnboarding, setOnboardingStep, useOnboardingState } from "@/lib/onboarding";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  titulo: { pt: "Passo a passo inicial · PokéIdle", en: "Getting started step by step · PokéIdle", es: "Paso a paso inicial · PokéIdle" },
  intro: {
    pt: (
      <>
        Siga estas etapas rápidas na primeira vez que configurar suas contas. Você pode reabrir este guia quando quiser{" "}
        <span className="hidden sm:inline">no menu lateral ou na barra do Navegador.</span>
        <span className="sm:hidden">no menu Mais.</span>
      </>
    ),
    en: (
      <>
        Follow these quick steps the first time you set up your accounts. You can reopen this guide anytime{" "}
        <span className="hidden sm:inline">from the side menu or the Browser bar.</span>
        <span className="sm:hidden">from the More menu.</span>
      </>
    ),
    es: (
      <>
        Sigue estos pasos rápidos la primera vez que configures tus cuentas. Puedes volver a abrir esta guía cuando quieras{" "}
        <span className="hidden sm:inline">desde el menú lateral o la barra del Navegador.</span>
        <span className="sm:hidden">desde el menú Más.</span>
      </>
    ),
  },
  etapas: { pt: "Etapas do passo a passo", en: "Step-by-step stages", es: "Etapas del paso a paso" },
  p1: { pt: "Passo 1 — Entre com sua conta pelo navegador embutido", en: "Step 1 — Sign in to your account in the built-in browser", es: "Paso 1 — Inicia sesión con tu cuenta en el navegador integrado" },
  p1a: {
    pt: () => <>Clique em <b className="text-fg">Adicionar conta</b> e faça login direto na janela do jogo (<b className="text-fg">pokeidle.io</b>) — até 4 contas com perfis isolados.</>,
    en: () => <>Click <b className="text-fg">Add account</b> and sign in right in the game window (<b className="text-fg">pokeidle.io</b>) — up to 4 accounts with isolated profiles.</>,
    es: () => <>Haz clic en <b className="text-fg">Añadir cuenta</b> e inicia sesión directamente en la ventana del juego (<b className="text-fg">pokeidle.io</b>) — hasta 4 cuentas con perfiles aislados.</>,
  },
  p1b: {
    pt: () => <><b className="text-fg">A automação sempre começa desativada</b> após o login e ao abrir o app. O bot não gasta itens, não troca de hunt e não joga pokébolas sozinho até você ativar.</>,
    en: () => <><b className="text-fg">Automation always starts off</b> after signing in and when opening the app. The bot won't spend items, change hunts or throw Poké Balls on its own until you turn it on.</>,
    es: () => <><b className="text-fg">La automatización siempre empieza desactivada</b> después de iniciar sesión y al abrir la app. El bot no gasta objetos, no cambia de hunt ni lanza Poké Balls solo hasta que la actives.</>,
  },
  p1c: {
    pt: "Feche o jogo em outros navegadores antes de conectar para evitar derrubar a sessão (login externo).",
    en: "Close the game in other browsers before connecting to avoid dropping the session (external login).",
    es: "Cierra el juego en otros navegadores antes de conectar para no tumbar la sesión (inicio de sesión externo).",
  },
  cadastradas: {
    pt: (v: { n: number }) => <>Contas cadastradas neste computador: <b>{v.n} / 4</b>.</>,
    en: (v: { n: number }) => <>Accounts added on this computer: <b>{v.n} / 4</b>.</>,
    es: (v: { n: number }) => <>Cuentas registradas en este equipo: <b>{v.n} / 4</b>.</>,
  },
  adicionarAgora: { pt: "Adicionar conta agora", en: "Add account now", es: "Añadir cuenta ahora" },
  abrirAjustes: { pt: "Abrir Contas e jogo", en: "Open Accounts & game", es: "Abrir Cuentas y juego" },
  p2: {
    pt: "Passo 2 — Revise itens equipados, hunt e automações antes de ligar",
    en: "Step 2 — Review equipped items, hunt and automations before turning on",
    es: "Paso 2 — Revisa los objetos equipados, la hunt y las automatizaciones antes de activar",
  },
  p2intro: {
    pt: "Abra os detalhes de cada conta para ajustar o que ela deve fazer antes de ligar a automação:",
    en: "Open each account's details to adjust what it should do before turning on automation:",
    es: "Abre los detalles de cada cuenta para ajustar lo que debe hacer antes de activar la automatización:",
  },
  c1t: { pt: "1. Poção, Pokébola e Revive", en: "1. Potion, Poké Ball and Revive", es: "1. Poción, Poké Ball y Revivir" },
  c1d: {
    pt: "Escolha nos botões do card, no painel do Navegador ou dentro do jogo qual item usar e repor.",
    en: "Pick which item to use and restock from the card buttons, the Browser panel or inside the game.",
    es: "Elige qué objeto usar y reponer en los botones de la tarjeta, en el panel del Navegador o dentro del juego.",
  },
  c2t: { pt: "2. Modo de Hunt", en: "2. Hunt mode", es: "2. Modo de hunt" },
  c2d: {
    pt: "Deixe em Manual, Fixa (um mapa específico) ou Automática (melhor hunt do simulador).",
    en: "Set it to Manual, Fixed (a specific map) or Automatic (best hunt from the simulator).",
    es: "Déjalo en Manual, Fija (un mapa específico) o Automática (mejor hunt del simulador).",
  },
  c3t: { pt: "3. Segurança e cura", en: "3. Safety and healing", es: "3. Seguridad y curación" },
  c3d: {
    pt: "Configure Auto-Centro de emergência (% de HP), poção reserva e piso mínimo de Gold.",
    en: "Set up the emergency Auto-Center (% HP), backup potion and minimum Gold floor.",
    es: "Configura el Auto-Centro de emergencia (% de HP), la poción de reserva y el mínimo de Oro.",
  },
  c4t: { pt: "4. Ativar automação", en: "4. Turn on automation", es: "4. Activar automatización" },
  c4d: {
    pt: () => <>Só depois de revisar tudo, clique em <b>Ativar automação</b> no card ou no Navegador.</>,
    en: () => <>Only after reviewing everything, click <b>Turn on automation</b> on the card or in the Browser.</>,
    es: () => <>Solo después de revisar todo, haz clic en <b>Activar automatización</b> en la tarjeta o en el Navegador.</>,
  },
  escolherConta: { pt: "Escolher conta para configurar automação", en: "Choose an account to set up automation", es: "Elegir cuenta para configurar la automatización" },
  abrirAutomacao: { pt: "Abrir Automação da conta", en: "Open account automation", es: "Abrir automatización de la cuenta" },
  semConta: {
    pt: "Adicione uma conta no Passo 1 primeiro para abrir as automações dela aqui.",
    en: "Add an account in Step 1 first to open its automations here.",
    es: "Primero añade una cuenta en el Paso 1 para abrir sus automatizaciones aquí.",
  },
  p3: {
    pt: "Passo 3 — Acompanhe no Navegador ou troque para Conexão direta",
    en: "Step 3 — Follow along in the Browser or switch to Direct connection",
    es: "Paso 3 — Sigue en el Navegador o cambia a Conexión directa",
  },
  p3a: {
    pt: () => <><b className="text-fg">Aba Navegador:</b> rode até 4 contas lado a lado (<b className="text-fg">Grade</b>, <b className="text-fg">Colunas</b>, <b className="text-fg">Linhas</b> ou <b className="text-fg">Foco</b>), com zoom, controle de som, destaque em janela própria e painel lateral completo.</>,
    en: () => <><b className="text-fg">Browser tab:</b> run up to 4 accounts side by side (<b className="text-fg">Grid</b>, <b className="text-fg">Columns</b>, <b className="text-fg">Rows</b> or <b className="text-fg">Focus</b>), with zoom, sound control, pop out to its own window and a full side panel.</>,
    es: () => <><b className="text-fg">Pestaña Navegador:</b> ejecuta hasta 4 cuentas lado a lado (<b className="text-fg">Cuadrícula</b>, <b className="text-fg">Columnas</b>, <b className="text-fg">Filas</b> o <b className="text-fg">Foco</b>), con zoom, control de sonido, desacoplar en ventana propia y panel lateral completo.</>,
  },
  p3b: {
    pt: () => <><b className="text-fg">Pausar conta vs Automação:</b> <b className="text-fg">Pausar</b> manda a conta para o Centro Pokémon e desconecta; <b className="text-fg">Pausar/Ativar automação</b> mantém a conta logada e liga ou segura apenas as ações do bot. Se a conta estiver pausada e você clicar em <b className="text-fg">Ativar automação</b>, ela volta e já inicia.</>,
    en: () => <><b className="text-fg">Pause account vs Automation:</b> <b className="text-fg">Pause</b> sends the account to the Pokémon Center and disconnects; <b className="text-fg">Pause/Turn on automation</b> keeps the account signed in and only starts or holds the bot's actions. If the account is paused and you click <b className="text-fg">Turn on automation</b>, it comes back and starts right away.</>,
    es: () => <><b className="text-fg">Pausar cuenta vs Automatización:</b> <b className="text-fg">Pausar</b> envía la cuenta al Centro Pokémon y la desconecta; <b className="text-fg">Pausar/Activar automatización</b> mantiene la cuenta conectada y solo activa o detiene las acciones del bot. Si la cuenta está pausada y haces clic en <b className="text-fg">Activar automatización</b>, vuelve y empieza enseguida.</>,
  },
  p3c: {
    pt: () => <><b className="text-fg">Conexão direta:</b> depois de logada pelo navegador, você pode alternar qualquer conta para <b className="text-fg">Conexão direta</b> para economizar memória mantendo todas as funções no painel.</>,
    en: () => <><b className="text-fg">Direct connection:</b> once signed in through the browser, you can switch any account to <b className="text-fg">Direct connection</b> to save memory while keeping every feature in the dashboard.</>,
    es: () => <><b className="text-fg">Conexión directa:</b> después de iniciar sesión por el navegador, puedes cambiar cualquier cuenta a <b className="text-fg">Conexión directa</b> para ahorrar memoria manteniendo todas las funciones en el panel.</>,
  },
  irNavegador: { pt: "Ir para o Navegador", en: "Go to the Browser", es: "Ir al Navegador" },
  verContas: { pt: "Ver painel Contas", en: "See Accounts dashboard", es: "Ver panel Cuentas" },
  p4: { pt: "Passo 4 — Alertas e ajustes finais (opcional)", en: "Step 4 — Alerts and final tweaks (optional)", es: "Paso 4 — Alertas y ajustes finales (opcional)" },
  p4d: {
    pt: () => <>Você pode receber avisos no <b className="text-fg">Discord</b> ou <b className="text-fg">Telegram</b> quando encontrar shinies, quedas, vendas no mercado ou relatório diário, além de ajustar o tempo de espera se abrir a conta fora do aplicativo.</>,
    en: () => <>You can get alerts on <b className="text-fg">Discord</b> or <b className="text-fg">Telegram</b> for shinies, disconnects, market sales or a daily report, and adjust the wait time if you open the account outside the app.</>,
    es: () => <>Puedes recibir avisos en <b className="text-fg">Discord</b> o <b className="text-fg">Telegram</b> cuando encuentres shinies, caídas, ventas en el mercado o el informe diario, además de ajustar el tiempo de espera si abres la cuenta fuera de la aplicación.</>,
  },
  configNotif: { pt: "Configurar notificações", en: "Set up notifications", es: "Configurar notificaciones" },
  pular: { pt: "Pular guia", en: "Skip guide", es: "Saltar guía" },
  anterior: { pt: "Anterior", en: "Previous", es: "Anterior" },
  proximo: { pt: "Próximo", en: "Next", es: "Siguiente" },
  concluir: { pt: "Concluir guia", en: "Finish guide", es: "Terminar guía" },
});

const STEPS = [
  { id: "conta", label: { pt: "1. Conectar conta", en: "1. Connect account", es: "1. Conectar cuenta" } },
  { id: "automacao", label: { pt: "2. Configurar automações", en: "2. Set up automations", es: "2. Configurar automatizaciones" } },
  { id: "navegador", label: { pt: "3. Navegador e Conexão direta", en: "3. Browser and Direct connection", es: "3. Navegador y Conexión directa" } },
  { id: "extras", label: { pt: "4. Alertas e dicas", en: "4. Alerts and tips", es: "4. Alertas y consejos" } },
] as const;

export function SetupGuideModal({
  onClose,
  onGoTab,
  onOpenNotifications,
}: {
  onClose: () => void;
  onGoTab: (tab: "dashboard" | "navegador" | "ajustes") => void;
  onOpenNotifications: () => void;
}) {
  const t = useT();
  const { step } = useOnboardingState();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const [selectedAcc, setSelectedAcc] = useState<string>(ids[0] ?? "");
  const [addOpen, setAddOpen] = useState(false);
  const [detailAcc, setDetailAcc] = useState<string | null>(null);
  const [liveAcc, setLiveAcc] = useState<string | null>(null);

  useEffect(() => {
    if (ids.length > 0 && (!selectedAcc || !ids.includes(selectedAcc))) {
      setSelectedAcc(ids[0]!);
    }
  }, [ids, selectedAcc]);

  const finish = () => {
    closeOnboarding(true);
    onClose();
  };

  return (
    <>
      <Modal title={t(m.titulo)} onClose={finish} wide>
        <div className="space-y-4">
          <p className="text-xs text-mute sm:text-sm">
            {t(m.intro)}
          </p>

          <nav aria-label={t(m.etapas)} className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {STEPS.map((s, idx) => {
              const active = step === idx;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setOnboardingStep(idx)}
                  aria-current={active ? "step" : undefined}
                  className={`rounded-well px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                    active ? "bg-brand text-void" : "bg-tile text-mute hover:bg-raised hover:text-fg"
                  }`}
                >
                  {t(s.label)}
                </button>
              );
            })}
          </nav>

          <div className="min-h-[360px]">
          {step === 0 && (
            <div className="space-y-3 rounded-card border border-line bg-tile/60 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-fg">
                <Monitor className="size-4 text-info" aria-hidden />
                {t(m.p1)}
              </div>
              <ul className="space-y-2 text-xs text-mute sm:text-sm">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  <span>
                    {t(m.p1a)}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                  <span>
                    {t(m.p1b)}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Globe className="mt-0.5 size-4 shrink-0 text-mute" aria-hidden />
                  <span>
                    {t(m.p1c)}
                  </span>
                </li>
              </ul>

              <Notice tone={ids.length > 0 ? "ok" : "warn"}>
                {t(m.cadastradas, { n: ids.length })}
              </Notice>

              <div className="flex flex-wrap gap-2">
                {ids.length < 4 && (
                  <button type="button" className="btn" data-active="true" onClick={() => setAddOpen(true)}>
                    <Plus className="size-4" aria-hidden />
                    {t(m.adicionarAgora)}
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    onGoTab("ajustes");
                    finish();
                  }}
                >
                  <SlidersHorizontal className="size-4" aria-hidden />
                  {t(m.abrirAjustes)}
                </button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3 rounded-card border border-line bg-tile/60 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-fg">
                <Bot className="size-4 text-brand" aria-hidden />
                {t(m.p2)}
              </div>
              <p className="text-xs text-mute sm:text-sm">
                {t(m.p2intro)}
              </p>
              <div className="grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-well bg-surface p-3">
                  <div className="font-semibold text-fg">{t(m.c1t)}</div>
                  <p className="mt-1 text-mute">{t(m.c1d)}</p>
                </div>
                <div className="rounded-well bg-surface p-3">
                  <div className="font-semibold text-fg">{t(m.c2t)}</div>
                  <p className="mt-1 text-mute">{t(m.c2d)}</p>
                </div>
                <div className="rounded-well bg-surface p-3">
                  <div className="font-semibold text-fg">{t(m.c3t)}</div>
                  <p className="mt-1 text-mute">{t(m.c3d)}</p>
                </div>
                <div className="rounded-well bg-surface p-3">
                  <div className="font-semibold text-fg">{t(m.c4t)}</div>
                  <p className="mt-1 text-mute">{t(m.c4d)}</p>
                </div>
              </div>

              {ids.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <select
                    aria-label={t(m.escolherConta)}
                    className="field text-sm"
                    value={selectedAcc}
                    onChange={(e) => setSelectedAcc(e.target.value)}
                  >
                    {ids.map((id) => (
                      <option key={id} value={id}>
                        {accounts[id]?.nick ?? id}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn"
                    data-active="true"
                    disabled={!selectedAcc}
                    onClick={() => selectedAcc && setDetailAcc(selectedAcc)}
                  >
                    <Bot className="size-4" aria-hidden />
                    {t(m.abrirAutomacao)}
                  </button>
                </div>
              ) : (
                <Notice tone="warn">{t(m.semConta)}</Notice>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3 rounded-card border border-line bg-tile/60 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-fg">
                <Sparkles className="size-4 text-info" aria-hidden />
                {t(m.p3)}
              </div>
              <ul className="space-y-2 text-xs text-mute sm:text-sm">
                <li>
                  {t(m.p3a)}
                </li>
                <li>
                  {t(m.p3b)}
                </li>
                <li>
                  {t(m.p3c)}
                </li>
              </ul>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn"
                  data-active="true"
                  onClick={() => {
                    onGoTab("navegador");
                    finish();
                  }}
                >
                  <Monitor className="size-4" aria-hidden />
                  {t(m.irNavegador)}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    onGoTab("dashboard");
                    finish();
                  }}
                >
                  {t(m.verContas)}
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3 rounded-card border border-line bg-tile/60 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-fg">
                <Bell className="size-4 text-brand" aria-hidden />
                {t(m.p4)}
              </div>
              <p className="text-xs text-mute sm:text-sm">
                {t(m.p4d)}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn"
                  data-active="true"
                  onClick={() => {
                    finish();
                    onOpenNotifications();
                  }}
                >
                  <Bell className="size-4" aria-hidden />
                  {t(m.configNotif)}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    onGoTab("ajustes");
                    finish();
                  }}
                >
                  <SlidersHorizontal className="size-4" aria-hidden />
                  {t(m.abrirAjustes)}
                </button>
              </div>
            </div>
          )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <button type="button" className="btn" onClick={finish}>
              {t(m.pular)}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn"
                disabled={step === 0}
                onClick={() => setOnboardingStep(step - 1)}
              >
                <ChevronLeft className="size-4" aria-hidden />
                {t(m.anterior)}
              </button>
              {step < STEPS.length - 1 ? (
                <button type="button" className="btn" data-active="true" onClick={() => setOnboardingStep(step + 1)}>
                  {t(m.proximo)}
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              ) : (
                <button type="button" className="btn" data-active="true" onClick={finish}>
                  {t(m.concluir)}
                </button>
              )}
            </div>
          </div>
        </div>
      </Modal>

      <AnimatePresence>{addOpen && <AddAccountDialog onClose={() => setAddOpen(false)} onDone={() => {}} />}</AnimatePresence>
      {detailAcc && (
        <AccountDetailModal
          accId={detailAcc}
          open
          initialTab="automacao"
          onClose={() => setDetailAcc(null)}
          onOpenLive={() => {
            setLiveAcc(detailAcc);
            setDetailAcc(null);
          }}
        />
      )}
      {liveAcc && <LiveModal accId={liveAcc} open onClose={() => setLiveAcc(null)} />}
    </>
  );
}
