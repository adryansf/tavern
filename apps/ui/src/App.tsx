import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "framer-motion";
import { Bell, BookmarkCheck, BookOpen, PanelLeftClose, PanelLeftOpen, Layers, LayoutDashboard, LayoutGrid, Map as MapIcon, Menu, MessagesSquare, Monitor, Package, RotateCcw, Settings, SlidersHorizontal, Store, Swords, Target, Ticket } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { OverflowMenu } from "@/components/OverflowMenu";
import { AccountCard, type CardDrag, type CardMode } from "@/components/AccountCard";
import { BulkActionsModal } from "@/components/BulkActionsModal";
import { CapturesView } from "@/components/CapturesView";
import { CollectionView } from "@/components/CollectionView";
import { ConnectionIndicator } from "@/components/ConnectionIndicator";
import { DeckToolbar, DeckView } from "@/components/DeckView";
import { GameSettingsView, NotificationsModal } from "@/components/GameSettingsView";
import { BrowserGameView } from "@/components/BrowserGameView";
import { AccountSelect, InventoryView } from "@/components/InventoryView";
import { MapaView } from "@/components/MapaView";
import { MarketView } from "@/components/market/MarketView";
import { PassView } from "@/components/PassView";
import { PvpView } from "@/components/PvpView";
import { SettingsView } from "@/components/SettingsView";
import { PrivacyPrompt } from "@/components/PrivacyPrompt";
import { UpdateBanner } from "@/components/UpdateBanner";
import { SetupGuideModal } from "@/components/SetupGuideModal";
import { ResourceMonitor } from "@/components/ResourceMonitor";
import { ResourceMeter } from "@/components/ResourceMeter";
import { OverviewView } from "@/components/OverviewView";
import { SummaryBar } from "@/components/SummaryBar";
import { ChatDock, ChatPopoutHost, ChatToggle, ChatView, useDockMode } from "@/components/Sidebars";
import { BrandMark, BrandWordmark, ConfirmDialog } from "@/components/ui";
import { AddGameHost, GameList, GameMark, GameSwitcher } from "@/components/GameSwitcher";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { useEscape } from "@/lib/escape";
import { setDeckLayout } from "@/lib/deckState";
import { closeOnboarding, isOnboardingDone, openOnboarding, useOnboardingState } from "@/lib/onboarding";
import { useCurrentGame } from "@/lib/games";
import { trackSection, useUsageSummary } from "@/lib/usage";
import { toggleNavCollapsed, useNavCollapsed } from "@/lib/navCollapse";
import { actions } from "@/lib/actions";
import { admin, call } from "@/lib/admin";
import { getLang, onLangChange } from "@/lib/lang";
import { startChat, totalUnread, useChat } from "@/lib/chat";
import { computeBestHuntSlug, type HuntOrder } from "@/lib/huntAdvisor";
import { parseHash } from "@/lib/nav";
import { loadPref, usePref, writePref } from "@/lib/prefs";
import { useAccountIds, useAccountsMap, useLink } from "@/lib/telemetry";
import { AccountCardSkeleton, ConnectingPill, LoadBar, Shimmer } from "@/components/Loading";
import { useCardOrder } from "@/lib/useCardOrder";
import { publishResourceAccounts, startResourceMonitor } from "@/lib/resources";
import { msgs, useT, type StrMsg } from "@/lib/i18n";

const m = msgs({
  navegador: { pt: "Navegador", en: "Browser", es: "Navegador" },
  carregandoContas: { pt: "Carregando as contas", en: "Loading accounts", es: "Cargando las cuentas" },
  carregando: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  nenhuma: {
    pt: "Nenhuma conta por aqui ainda. Cadastre suas contas em Contas e jogo.",
    en: "No accounts here yet. Add your accounts in Accounts & game.",
    es: "Todavía no hay cuentas aquí. Registra tus cuentas en Cuentas y juego.",
  },
  gerenciar: { pt: "Gerenciar contas", en: "Manage accounts", es: "Gestionar cuentas" },
  erroZerar: { pt: "Não foi possível zerar a sessão.", en: "Couldn't reset the session.", es: "No se pudo reiniciar la sesión." },
  emMassaAria: { pt: "Ações em massa", en: "Bulk actions", es: "Acciones en masa" },
  emMassaTitle: {
    pt: "Pausar/retomar todas, enviar ao Centro, equipar poção/bola ou trocar hunt em massa",
    en: "Pause/resume all, send to the Center, equip potion/ball or change hunt in bulk",
    es: "Pausar/reanudar todas, enviar al Centro, equipar poción/ball o cambiar de hunt en masa",
  },
  emMassa: { pt: "Em massa", en: "Bulk actions", es: "Acciones en masa" },
  notificacoes: { pt: "Notificações", en: "Notifications", es: "Notificaciones" },
  notificacoesNaoLidas: {
    pt: (v: { n: number }) => (v.n === 1 ? "Notificações (1 não lida)" : `Notificações (${v.n} não lidas)`),
    en: (v: { n: number }) => (v.n === 1 ? "Notifications (1 unread)" : `Notifications (${v.n} unread)`),
    es: (v: { n: number }) => (v.n === 1 ? "Notificaciones (1 sin leer)" : `Notificaciones (${v.n} sin leer)`),
  },
  notificacoesTitle: { pt: "Alertas e envio para Discord / Telegram", en: "Alerts and sending to Discord / Telegram", es: "Alertas y envío a Discord / Telegram" },
  zerar: { pt: "Zerar sessão", en: "Reset session", es: "Reiniciar sesión" },
  zerarTitle: {
    pt: "Zerar o tempo, os itens e os shinies da sessão de todas as contas",
    en: "Reset the session time, items and shinies for all accounts",
    es: "Reiniciar el tiempo, los objetos y los shinies de la sesión de todas las cuentas",
  },
  secoes: { pt: "Seções", en: "Sections", es: "Secciones" },
  abrirGuia: { pt: "Abrir passo a passo inicial", en: "Open getting started guide", es: "Abrir paso a paso inicial" },
  passoAPasso: { pt: "Passo a passo", en: "Step by step", es: "Paso a paso" },
  expandir: { pt: "Expandir menu", en: "Expand menu", es: "Expandir menú" },
  recolher: { pt: "Recolher menu", en: "Collapse menu", es: "Contraer menú" },
  contasConectadas: { pt: "contas conectadas", en: "accounts connected", es: "cuentas conectadas" },
  maisAcoes: { pt: "Mais ações", en: "More actions", es: "Más acciones" },
  ate4: { pt: "Até 4 contas lado a lado", en: "Up to 4 accounts side by side", es: "Hasta 4 cuentas lado a lado" },
  zerarConfirm: { pt: "Zerar a sessão das contas?", en: "Reset the accounts' session?", es: "¿Reiniciar la sesión de las cuentas?" },
  zerando: { pt: "Zerando…", en: "Resetting…", es: "Reiniciando…" },
  zerarMsg: {
    pt: () => <>O <b className="text-fg">tempo da sessão</b> e os <b className="text-fg">itens coletados e os shinies</b> de todas as contas voltam a zero. Nada muda nas contas nem no jogo.</>,
    en: () => <>The <b className="text-fg">session time</b> and the <b className="text-fg">collected items and shinies</b> of all accounts go back to zero. Nothing changes in the accounts or the game.</>,
    es: () => <>El <b className="text-fg">tiempo de la sesión</b> y los <b className="text-fg">objetos recolectados y los shinies</b> de todas las cuentas vuelven a cero. Nada cambia en las cuentas ni en el juego.</>,
  },
  todasSecoes: { pt: "Todas as seções", en: "All sections", es: "Todas las secciones" },
  navegacao: { pt: "Navegação", en: "Navigation", es: "Navegación" },
  mais: { pt: "Mais", en: "More", es: "Más" },
});

type Tab = "visao-geral" | "dashboard" | "navegador" | "inventario" | "colecao" | "capturas" | "mapa" | "mercado" | "passe" | "pvp" | "ajustes" | "config" | "chat";
const TABS: { id: Tab; label: StrMsg; Icon: typeof Package }[] = [
  { id: "dashboard", label: { pt: "Contas", en: "Accounts", es: "Cuentas" }, Icon: LayoutDashboard },
  { id: "navegador", label: { pt: "Navegador", en: "Browser", es: "Navegador" }, Icon: Monitor },
  { id: "inventario", label: { pt: "Inventários", en: "Inventories", es: "Inventarios" }, Icon: Package },
  { id: "colecao", label: { pt: "Coleção", en: "Collection", es: "Colección" }, Icon: BookmarkCheck },
  { id: "capturas", label: { pt: "Capturas", en: "Catches", es: "Capturas" }, Icon: Target },
  { id: "mapa", label: { pt: "Mapa", en: "Map", es: "Mapa" }, Icon: MapIcon },
  { id: "mercado", label: { pt: "Mercado", en: "Market", es: "Mercado" }, Icon: Store },
  { id: "passe", label: { pt: "Passe", en: "Pass", es: "Pase" }, Icon: Ticket },
  { id: "pvp", label: { pt: "PVP", en: "PvP", es: "PvP" }, Icon: Swords },
  { id: "ajustes", label: { pt: "Contas e jogo", en: "Accounts & game", es: "Cuentas y juego" }, Icon: SlidersHorizontal },
  { id: "config", label: { pt: "Configurações", en: "Settings", es: "Configuración" }, Icon: Settings },
];
/** Celular: quatro atalhos fixos + "Mais", que abre a lista completa. */
const MOBILE_MAIN: Tab[] = ["dashboard", "mapa", "mercado", "chat"];
const MOBILE_SHORT: Partial<Record<Tab, StrMsg>> = {};
type TabDef = { id: Tab; label: StrMsg; Icon: typeof Package };
const CHAT_TAB: TabDef = { id: "chat", label: { pt: "Chat", en: "Chat", es: "Chat" }, Icon: MessagesSquare };
/** Visão geral: é do app (todos os jogos), não de um jogo; fica acima do seletor de jogos. */
const OVERVIEW_TAB: TabDef = { id: "visao-geral", label: { pt: "Visão geral", en: "Overview", es: "Vista general" }, Icon: LayoutGrid };
const tabDef = (id: Tab): TabDef => (id === "chat" ? CHAT_TAB : id === "visao-geral" ? OVERVIEW_TAB : TABS.find((t) => t.id === id)!);
/** Seções do PokéIdle (hoje o único jogo com interface; veja lib/games.ts). Menu lateral: as telas do jogo em cima, as configurações gerais do sistema no rodapé. */
const NAV_MAIN = TABS.filter((t) => t.id !== "config");
const MODES: { id: CardMode; label: StrMsg }[] = [
  { id: "resumo", label: { pt: "Resumo", en: "Summary", es: "Resumen" } },
  { id: "sessao", label: { pt: "Sessão", en: "Session", es: "Sesión" } },
];

const EASE = [0.22, 1, 0.36, 1] as const;
const HASH_TABS: Tab[] = ["visao-geral", "navegador", "inventario", "colecao", "capturas", "mapa", "mercado", "passe", "pvp", "ajustes", "config", "chat"];
const readTab = (): Tab => {
  const t = parseHash().tab as Tab;
  return HASH_TABS.includes(t) ? t : "dashboard";
};
// Última aba aberta: ao abrir o app sem hash, volta para ela (o chat nunca é restaurado; com hash, o hash manda).
const LAST_TABS: readonly Tab[] = ["dashboard", ...HASH_TABS.filter((t) => t !== "chat")];
const restoreLastTab = () => {
  if (location.hash.replace(/^#/, "")) return;
  const t = loadPref<Tab>("app.aba", LAST_TABS, "dashboard");
  if (t !== "dashboard") history.replaceState(null, "", `#${t}`);
};
const TITLES: Record<Tab, StrMsg> = {
  "visao-geral": OVERVIEW_TAB.label,
  dashboard: { pt: "Contas", en: "Accounts", es: "Cuentas" },
  navegador: { pt: "Navegador", en: "Browser", es: "Navegador" },
  inventario: { pt: "Inventários", en: "Inventories", es: "Inventarios" },
  colecao: { pt: "Coleção", en: "Collection", es: "Colección" },
  capturas: { pt: "Capturas", en: "Catches", es: "Capturas" },
  mapa: { pt: "Mapa", en: "Map", es: "Mapa" },
  mercado: { pt: "Mercado", en: "Market", es: "Mercado" },
  passe: { pt: "Passe de Batalha", en: "Battle Pass", es: "Pase de Batalla" },
  pvp: { pt: "PVP", en: "PvP", es: "PvP" },
  ajustes: { pt: "Contas e jogo", en: "Accounts & game", es: "Cuentas y juego" },
  config: { pt: "Configurações", en: "Settings", es: "Configuración" },
  chat: { pt: "Chat", en: "Chat", es: "Chat" },
};

function UnreadBadge({ className = "" }: { className?: string }) {
  const u = totalUnread(useChat());
  if (u.n === 0) return null;
  return (
    <span className={`tnum min-w-4 rounded-full px-1 text-center text-[10px] font-extrabold leading-4 text-void ${u.mention ? "bg-danger" : "bg-brand"} ${className}`}>
      {u.n > 99 ? "99+" : u.n}
    </span>
  );
}

/** Item do menu lateral. Entre 640 e 1024px (ou com o menu recolhido) ele vira trilho de ícones e o rótulo vai para o title. */
function NavItem({ id, label: labelMsg, Icon, active, onGo }: TabDef & { active: boolean; onGo: (t: Tab) => void }) {
  const t = useT();
  const label = t(labelMsg);
  return (
    <button
      type="button"
      onClick={() => onGo(id)}
      aria-current={active ? "page" : undefined}
      title={label}
      className={`group relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[15px] font-medium transition-colors duration-150 rail:justify-center rail:px-0 ${
        active ? "bg-raised text-fg" : "text-mute hover:bg-tile hover:text-fg"
      }`}
    >
      {active && <motion.span layoutId="nav-mark" className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-brand" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
      <Icon className={`size-[18px] shrink-0 ${active ? "text-brand" : ""}`} aria-hidden />
      <span className="truncate rail:sr-only">{label}</span>
    </button>
  );
}

/** Botão da barra de baixo (celular). */
function MobileTabButton({ id, label: labelMsg, Icon, active, onGo }: TabDef & { active: boolean; onGo: (t: Tab) => void }) {
  const t = useT();
  const label = t(labelMsg);
  return (
    <button
      type="button"
      onClick={() => onGo(id)}
      aria-current={active ? "page" : undefined}
      className={`relative flex min-w-0 flex-col items-center gap-1 pb-1.5 pt-2 text-[11px] font-semibold transition-colors ${active ? "text-brand" : "text-mute"}`}
    >
      <span className="relative">
        <Icon className="size-5" aria-hidden />
        {id === "chat" && !active && <UnreadBadge className="absolute -right-3 -top-1.5" />}
      </span>
      <span className="max-w-full truncate px-0.5">{label}</span>
    </button>
  );
}

/** Seletor segmentado: texto simples, a opção ativa ganha sublinhado rosa que desliza. */
function Segmented<T extends string>({
  id,
  className = "",
  options,
  value,
  onChange,
}: {
  id: string;
  className?: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className={`flex gap-4 ${className}`} role="tablist">
      {options.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={`relative py-1.5 text-sm font-semibold transition-colors duration-150 ${value === o.id ? "text-fg" : "text-mute hover:text-fg"}`}
        >
          {o.label}
          {value === o.id && <motion.span layoutId={`${id}-line`} className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-brand" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
        </button>
      ))}
    </div>
  );
}

/** Com mouse o card arrasta direto; no celular (sem mouse) só depois de segurar, para o dedo continuar rolando a página. */
const useFinePointer = () => {
  const [fine, setFine] = useState(() => matchMedia("(pointer: fine)").matches);
  useEffect(() => {
    const m = matchMedia("(pointer: fine)");
    const on = () => setFine(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return fine;
};

function Dashboard({ mode, onOpenAccounts }: { mode: CardMode; onOpenAccounts: () => void }) {
  const t = useT();
  const ids = useAccountIds();
  const link = useLink();
  const { order, swap } = useCardOrder(ids);
  const canDrag = useFinePointer();
  const last = useRef({ target: "", at: 0 });

  // Ao passar o card arrastado por cima de outro, os dois trocam de lugar (o outro anima para a vaga).
  const onDragOver = useCallback(
    (id: string, p: { x: number; y: number }) => {
      const hit = document
        .elementsFromPoint(p.x - window.scrollX, p.y - window.scrollY)
        .map((e) => e.closest<HTMLElement>("[data-card-id]"))
        .find((e) => e && e.dataset.cardId !== id);
      const target = hit?.dataset.cardId;
      if (!target) {
        last.current.target = ""; // saiu de cima de qualquer card: pode voltar a trocar com o mesmo
        return;
      }
      const now = performance.now();
      if (target === last.current.target || now - last.current.at < 320) return;
      last.current = { target, at: now };
      swap(id, target);
    },
    [swap],
  );
  const drag: CardDrag = { canDrag, onDragOver };

  return (
    <div className="space-y-2.5 sm:space-y-3">
      <SummaryBar />
      {ids.length === 0 && !link.lastMessageAt ? (
        // Ainda não chegou nada do núcleo: cards em esqueleto, para ficar claro que está carregando.
        <div className="grid grid-cols-1 gap-2.5 sm:gap-3 lg:grid-cols-2" aria-busy="true" aria-label={t(m.carregandoContas)}>
          {[0, 1].map((i) => (
            <div key={i} className="card relative p-3 sm:p-4">
              <LoadBar className="inset-x-4" />
              <div className="flex items-center gap-3">
                <Shimmer className="size-11 shrink-0 !rounded-full sm:size-14" />
                <div className="flex-1 space-y-2">
                  <Shimmer className="h-5 w-32" />
                  <Shimmer className="h-4 w-56 max-w-full" />
                </div>
                <ConnectingPill label={t(m.carregando)} />
              </div>
              <AccountCardSkeleton />
            </div>
          ))}
        </div>
      ) : ids.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <p className="text-mute">{t(m.nenhuma)}</p>
          <button type="button" className="btn" data-active="true" onClick={onOpenAccounts}>
            {t(m.gerenciar)}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:gap-3 lg:grid-cols-2">
          {order.map((id, i) => (
            <AccountCard key={id} id={id} mode={mode} index={i} drag={drag} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const t = useT();
  const [tab, setTab] = useState<Tab>(() => {
    restoreLastTab();
    return readTab();
  });
  useEffect(() => {
    if (LAST_TABS.includes(tab)) writePref("app.aba", tab);
  }, [tab]);
  const [mode, setMode] = usePref<CardMode>("contas.modo", ["resumo", "sessao"], "resumo");
  const [notifyTab, setNotifyTab] = useState<"alerts" | "channels" | null>(null);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState(0);

  const refreshAlerts = useCallback(() => {
    admin
      .notifications(1)
      .then((r) => setUnreadAlerts(r.unreadCount))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshAlerts();
    const t = window.setInterval(refreshAlerts, 6000);
    return () => window.clearInterval(t);
  }, [refreshAlerts]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetErr, setResetErr] = useState("");
  const doReset = async () => {
    setResetBusy(true);
    setResetErr("");
    try {
      await actions.resetSession();
      setResetOpen(false);
    } catch (e) {
      setResetErr(e instanceof Error ? e.message : t(m.erroZerar));
    } finally {
      setResetBusy(false);
    }
  };
  // Filtro de conta compartilhado por Inventários, Coleção e Capturas ("#capturas?conta=acc3" pré-seleciona).
  // Fica salvo entre aberturas; o ?conta= do hash tem prioridade.
  const [account, setAccount] = useState(() => parseHash().account ?? loadPref<string>("filtro.conta", () => true, "all"));
  useEffect(() => writePref("filtro.conta", account), [account]);
  const ids = useAccountIds();
  // Conta salva que não existe mais volta para "Todas".
  useEffect(() => {
    if (account !== "all" && ids.length > 0 && !ids.includes(account)) setAccount("all");
  }, [account, ids]);
  const accounts = useAccountsMap();
  const online = ids.filter((i) => accounts[i]?.status === "online").length;
  useUsageSummary(ids.length);

  useEffect(() => startResourceMonitor(), []);
  useEffect(() => {
    publishResourceAccounts(Object.values(accounts).map((a) => ({
      accountId: a.id,
      nick: a.nick,
      mode: a.control?.mode === "browser" ? "browser" : "direct",
    })));
  }, [accounts]);

  // Sincroniza o Auto-Hunt das contas online com o simulador real do Mapa (hunt-worker.js),
  // garantindo que "Retomar farm" e trocas automáticas levem exatamente para a #1 do Mapa.
  // O snapshot chega a cada 1 s: o cálculo não pode ser cancelado a cada render (antes o resultado era
  // descartado e a assinatura marcada como feita, então a hunt nunca acompanhava o nível do Pokémon).
  const syncedSigRef = useRef<Record<string, string>>({});
  const inFlightRef = useRef<Record<string, string>>({});
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    for (const id of ids) {
      const a = accounts[id];
      if (!a || a.status !== "online" || !a.automation?.autoBestHunt) continue;
      const prio = (a.automation.autoBestHuntPriority || "xp") as HuntOrder;
      const reg = a.automation.autoBestHuntRegion || "all";
      const sig = `${a.pokemon?.id ?? ""}|${a.pokemon?.level ?? ""}|${a.level}|${prio}|${reg}`;
      if (syncedSigRef.current[id] === sig || inFlightRef.current[id] === sig) continue;
      inFlightRef.current[id] = sig;
      void computeBestHuntSlug(id, prio, reg)
        .then((res) => {
          if (!mountedRef.current) return;
          syncedSigRef.current[id] = sig;
          const cur = accountsRef.current[id]?.automation;
          if (!cur?.autoBestHunt) return;
          // Prioridade/região mudaram durante o cálculo: o próximo snapshot dispara um novo cálculo.
          if ((cur.autoBestHuntPriority || "xp") !== prio || (cur.autoBestHuntRegion || "all") !== reg) return;
          const slug = res?.slug ?? "";
          if (slug !== (cur.autoBestHuntSlug || "")) {
            void actions.setAutomation(id, { autoBestHuntSlug: slug }).catch(() => {
              delete syncedSigRef.current[id];
            });
          }
        })
        .catch(() => {
          // Falhou (worker/rede): espera 1 min antes de tentar de novo, sem martelar a cada snapshot.
          syncedSigRef.current[id] = sig;
          window.setTimeout(() => {
            if (syncedSigRef.current[id] === sig) delete syncedSigRef.current[id];
          }, 60_000);
        })
        .finally(() => {
          if (inFlightRef.current[id] === sig) delete inFlightRef.current[id];
        });
    }
  }, [ids, accounts]);

  useEffect(() => {
    const on = () => {
      const { tab: t, account: acc } = parseHash();
      if (acc) {
        if (t === "navegador") {
          setDeckLayout("focus", acc);
        } else {
          setAccount(acc);
        }
        history.replaceState(null, "", `#${t}`); // limpa o ?conta= para não fixar o filtro ao recarregar
      }
      setTab(readTab());
    };
    on();
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  // O chat começa a ouvir assim que o painel abre (para contar não lidas) e, fora do celular, vive na bandeja, não numa aba.
  const dock = useDockMode();
  useEffect(() => startChat(), []);
  useEffect(() => {
    if (tab === "chat" && dock !== "mobile") {
      location.hash = "";
      setTab("dashboard");
    }
  }, [tab, dock]);

  // Toda troca de aba começa no topo (inclusive voltar/avançar do navegador).
  const toTop = () => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  };
  useEffect(() => {
    toTop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const go = (t: Tab) => {
    location.hash = t === "dashboard" ? "" : t;
    setTab(t);
  };

  // "Verificar atualizações…" da bandeja ou do menu do macOS: abre as configurações na parte de atualizações.
  useEffect(
    () =>
      window.tavern?.updates?.onShow(() => {
        location.hash = "config";
        setTab("config");
        window.setTimeout(() => document.getElementById("cfg-atualizacoes")?.scrollIntoView({ block: "start" }), 50);
      }),
    [],
  );

  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const sync = () => {
      document.documentElement.style.setProperty("--header-h", `${Math.round(el.getBoundingClientRect().height)}px`);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      ro.disconnect();
      document.documentElement.style.removeProperty("--header-h");
    };
  }, []);

  const [moreOpen, setMoreOpen] = useState(false);
  useHideDeckViews(moreOpen);
  useEscape(() => setMoreOpen(false), moreOpen);
  const onboarding = useOnboardingState();
  const [privacyReady, setPrivacyReady] = useState(() => !window.tavern?.privacy);
  const onboardingAutoOpened = useRef(false);
  const navCollapsed = useNavCollapsed();
  const game = useCurrentGame();
  // Jogos adicionados pelo endereço: uma tela só (o painel de contas), sem as seções do PokéIdle.
  // As Configurações do sistema continuam acessíveis.
  const browserOnly = game.kind === "browser";
  const showBrowserGame = browserOnly && tab !== "config" && tab !== "visao-geral";
  useEffect(() => trackSection(showBrowserGame ? "jogo_navegador" : tab), [tab, showBrowserGame]);
  const fullBleed = tab === "navegador" || showBrowserGame;
  // O chat é do PokéIdle: some na tela de um jogo adicionado e na visão geral (que é do app todo).
  const hideChat = showBrowserGame || tab === "visao-geral";
  const goMobile = (t: Tab) => {
    setMoreOpen(false);
    go(t);
  };
  const inMore = !MOBILE_MAIN.includes(tab);

  // O núcleo escreve erros, avisos e notificações no idioma do app.
  useEffect(() => {
    const send = (lang: string) => void call("PUT", "/api/host/lang", { lang }).catch(() => {});
    send(getLang());
    return onLangChange(send);
  }, []);

  useEffect(() => {
    if (!privacyReady || onboardingAutoOpened.current) return;
    onboardingAutoOpened.current = true;
    if (!isOnboardingDone() && !browserOnly) openOnboarding(0);
  }, [privacyReady, browserOnly]);

  useEffect(() => {
    if (tab !== "navegador") {
      void window.tavern?.deck?.sync([]);
    }
  }, [tab]);

  useEffect(() => {
    return window.tavern?.deck?.onFocus((accountId) => {
      setDeckLayout("focus", accountId);
      go("navegador");
    });
  }, [go]);

  const actionsBar = showBrowserGame ? null :
    tab === "navegador" ? (
      <DeckToolbar onOpenBulk={() => setBulkOpen(true)} onOpenResources={() => setResourcesOpen(true)} />
    ) : tab === "dashboard" ? (
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <button type="button" aria-label={t(m.emMassaAria)} className="btn hidden md:inline-flex" onClick={() => setBulkOpen(true)} title={t(m.emMassaTitle)}>
          <Layers className="size-4" aria-hidden />
          <span>{t(m.emMassa)}</span>
        </button>
        <button
          type="button"
          aria-label={unreadAlerts > 0 ? t(m.notificacoesNaoLidas, { n: unreadAlerts }) : t(m.notificacoes)}
          className="btn relative"
          onClick={() => setNotifyTab("alerts")}
          title={t(m.notificacoesTitle)}
        >
          <Bell className="size-4" aria-hidden />
          <span className="hidden md:inline">{t(m.notificacoes)}</span>
          {unreadAlerts > 0 && (
            <span className="tnum -mr-1 rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-black leading-none text-void" aria-hidden>
              {unreadAlerts > 99 ? "99+" : unreadAlerts}
            </span>
          )}
        </button>
        <button type="button" aria-label={t(m.zerar)} className="btn hidden md:inline-flex" onClick={() => setResetOpen(true)} title={t(m.zerarTitle)}>
          <RotateCcw className="size-4" aria-hidden />
          <span>{t(m.zerar)}</span>
        </button>
        {/* Celular: sem espaço para rótulos, as ações menos usadas vão para um menu com nome escrito (só ícone não dizia o que faziam). */}
        <OverflowMenu
          className="md:hidden"
          label={t(m.maisAcoes)}
          items={[
            { icon: Layers, label: t(m.emMassa), hint: t(m.emMassaTitle), onSelect: () => setBulkOpen(true) },
            { icon: RotateCcw, label: t(m.zerar), hint: t(m.zerarTitle), onSelect: () => setResetOpen(true) },
          ]}
        />
      </div>
    ) : tab === "inventario" || tab === "colecao" || tab === "capturas" ? (
      <AccountSelect value={account} onChange={setAccount} />
    ) : null;

  return (
    <MotionConfig reducedMotion="user">
      {/* Menu lateral (computador e tablet). Abaixo de 1024px, ou recolhido pelo botão, vira um trilho só de ícones. */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-16 flex-col border-r border-line bg-void transition-[width] duration-300 sm:flex lg:w-[var(--sidebar-w)]">
        <div className="flex h-16 items-center gap-2.5 px-4 rail:justify-center rail:px-0">
          <BrandMark className="size-8 shrink-0" />
          <BrandWordmark className="h-[18px] rail:hidden" />
        </div>
        {/* A visão geral (do app) fica acima do seletor; o mesmo LayoutGroup deixa a marca do item ativo deslizar entre ela e as seções. */}
        <LayoutGroup id="nav">
          <div className="px-2 pb-2 lg:px-3 rail:px-2">
            <NavItem {...OVERVIEW_TAB} active={tab === "visao-geral"} onGo={go} />
          </div>
          <GameSwitcher onPick={() => tab === "visao-geral" && go("dashboard")} />
          <nav aria-label={t(m.secoes)} className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-2 lg:px-3 rail:px-2">
            {browserOnly ? (
              <NavItem id="dashboard" label={m.navegador} Icon={Monitor} active={showBrowserGame} onGo={go} />
            ) : (
              NAV_MAIN.map((d) => <NavItem key={d.id} {...d} active={tab === d.id} onGo={go} />)
            )}
            <div className="mt-auto space-y-0.5 border-t border-line pt-2">
              {!browserOnly && <button
                type="button"
                onClick={() => openOnboarding(0)}
                title={t(m.abrirGuia)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-mute transition-colors hover:bg-raised/60 hover:text-fg rail:justify-center rail:px-0"
              >
                <BookOpen className="size-4 shrink-0" aria-hidden />
                <span className="rail:sr-only">{t(m.passoAPasso)}</span>
              </button>}
              <NavItem {...tabDef("config")} active={tab === "config"} onGo={go} />
              <button
                type="button"
                onClick={toggleNavCollapsed}
                aria-expanded={!navCollapsed}
                title={navCollapsed ? t(m.expandir) : t(m.recolher)}
                className="hidden w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-mute transition-colors hover:bg-raised/60 hover:text-fg rail:justify-center rail:px-0 lg:flex"
              >
                {navCollapsed ? <PanelLeftOpen className="size-4 shrink-0" aria-hidden /> : <PanelLeftClose className="size-4 shrink-0" aria-hidden />}
                <span className="rail:sr-only">{navCollapsed ? t(m.expandir) : t(m.recolher)}</span>
              </button>
            </div>
          </nav>
        </LayoutGroup>
        <div className="flex flex-col gap-2 border-t border-line px-4 py-3 rail:items-center rail:px-2">
          <UpdateBanner />
          <ConnectionIndicator
            count={browserOnly ? undefined : `${online}/${ids.length}`}
            countLabel={browserOnly ? undefined : `${online}/${ids.length} ${t(m.contasConectadas)}`}
          />
          {!browserOnly && <p className="text-xs text-mute rail:hidden">
            <span className="tnum font-semibold text-fg">
              {online}/{ids.length}
            </span>{" "}
            {t(m.contasConectadas)}
          </p>}
          <ResourceMeter onOpen={() => go("visao-geral")} />
        </div>
      </aside>

      <div className="min-h-screen pb-24 transition-[padding] duration-300 sm:pb-0 sm:pl-16 lg:pl-[var(--sidebar-w)]" style={{ paddingRight: "var(--chat-w, 0px)" }}>
        {/* Barra superior: título da seção à esquerda, ações da seção e o chat à direita. */}
        <header ref={headerRef} className="sticky top-0 z-20 border-b border-line bg-void/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
          <div className={`frame-w mx-auto flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:min-h-16 sm:px-6 ${fullBleed ? "max-w-none" : ""}`}>
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {tab === "ajustes" || showBrowserGame ? (
                <GameMark game={game} className="size-6 shrink-0 sm:size-7" />
              ) : (
                <BrandMark className="size-6 shrink-0 sm:hidden" />
              )}
              <div className="min-w-0">
                <h1 className="truncate text-xl font-bold leading-tight sm:text-2xl">
                  {showBrowserGame ? game.name : tab === "ajustes" ? `${t(TITLES[tab])} · ${game.name}` : t(TITLES[tab])}
                </h1>
                {tab !== "config" && tab !== "visao-geral" && (
                  <p className="text-xs text-mute sm:hidden">
                    {showBrowserGame ? (
                      t(m.ate4)
                    ) : (
                      <>
                        {game.name} · <span className="tnum">{online}/{ids.length}</span> {t(m.contasConectadas)}
                      </>
                    )}
                  </p>
                )}
              </div>
            </div>
            <div className="sm:hidden">
              <ConnectionIndicator />
            </div>
            <LayoutGroup id="sub">
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                {tab === "dashboard" && !showBrowserGame && <Segmented id="mode" options={MODES.map((o) => ({ id: o.id, label: t(o.label) }))} value={mode} onChange={setMode} className="mr-auto sm:mr-2" />}
                {actionsBar}
                {dock !== "mobile" && !hideChat && <ChatToggle />}
              </div>
            </LayoutGroup>
          </div>
        </header>

        <AnimatePresence>
          {resourcesOpen && <ResourceMonitor onClose={() => setResourcesOpen(false)} />}
        </AnimatePresence>
        <AnimatePresence>
          {notifyTab && (
            <NotificationsModal
              key={notifyTab}
              initialTab={notifyTab}
              onClose={() => {
                setNotifyTab(null);
                refreshAlerts();
              }}
              onChanged={refreshAlerts}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>{bulkOpen && <BulkActionsModal onClose={() => setBulkOpen(false)} />}</AnimatePresence>
        <AnimatePresence>
          {onboarding.open && (
            <SetupGuideModal
              onClose={() => closeOnboarding(true)}
              onGoTab={(t) => go(t)}
              onOpenNotifications={() => setNotifyTab("channels")}
            />
          )}
        </AnimatePresence>

        <ConfirmDialog
          open={resetOpen}
          title={t(m.zerarConfirm)}
          busy={resetBusy}
          busyLabel={t(m.zerando)}
          danger={false}
          confirmLabel={t(m.zerar)}
          onCancel={() => !resetBusy && setResetOpen(false)}
          onConfirm={() => void doReset()}
          message={
            <>
              {t(m.zerarMsg)}
              {resetErr && <div className="mt-2 text-danger">{resetErr}</div>}
            </>
          }
        />

        <main className={fullBleed ? "flex h-[calc(100dvh-4rem)] min-h-0 flex-col p-2 sm:p-3" : "frame-w mx-auto px-2 py-3 sm:px-6 sm:py-5"}>
          {showBrowserGame ? (
            <BrowserGameView key={game.id} game={game} />
          ) : tab === "navegador" ? (
            <DeckView />
          ) : (
            /* Fade só em CSS e sem preenchimento final: um wrapper do framer-motion deixa will-change/opacity e cria
               um contexto de empilhamento que prende os modais (fixed, z-50) abaixo da barra superior. */
            <div key={tab} className="animate-[fadeIn_150ms_ease-out]">
              {tab === "visao-geral" ? (
                <OverviewView />
              ) : tab === "dashboard" ? (
                <Dashboard mode={mode} onOpenAccounts={() => go("ajustes")} />
              ) : tab === "inventario" ? (
                <InventoryView account={account} />
              ) : tab === "colecao" ? (
                <CollectionView account={account} />
              ) : tab === "capturas" ? (
                <CapturesView account={account} />
              ) : tab === "mapa" ? (
                <MapaView />
              ) : tab === "mercado" ? (
                <MarketView />
              ) : tab === "passe" ? (
                <PassView />
              ) : tab === "pvp" ? (
                <PvpView />
              ) : tab === "ajustes" ? (
                <GameSettingsView />
              ) : tab === "chat" ? (
                <ChatView />
              ) : (
                <SettingsView />
              )}
            </div>
          )}
        </main>
      </div>
      {dock !== "mobile" && !hideChat && <ChatDock mode={dock} />}
      <ChatPopoutHost />
      <AddGameHost />
      <PrivacyPrompt
        onResolved={() => setPrivacyReady(true)}
        onOpenSettings={() => {
          go("config");
          window.setTimeout(() => document.getElementById("cfg-privacidade")?.scrollIntoView({ block: "start" }), 50);
        }}
      />

      {/* Celular: lista completa das seções, aberta pelo "Mais". */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div className="fixed inset-0 z-40 bg-black/60 sm:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMoreOpen(false)}>
            <motion.nav
              aria-label={t(m.todasSecoes)}
              className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-surface px-3 pb-[calc(5rem+env(safe-area-inset-bottom))] pt-3"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.28, ease: EASE }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" aria-hidden />
              <div className="mb-3 empty:hidden">
                <UpdateBanner variant="full" />
              </div>
              <button
                type="button"
                onClick={() => goMobile("visao-geral")}
                aria-current={tab === "visao-geral" ? "page" : undefined}
                className={`mb-3 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold ${tab === "visao-geral" ? "bg-raised text-brand" : "bg-tile text-fg"}`}
              >
                <LayoutGrid className="size-4" aria-hidden />
                {t(OVERVIEW_TAB.label)}
              </button>
              <div className="mb-3 rounded-xl bg-tile p-1.5">
                <GameList
                  onPick={() => {
                    setMoreOpen(false);
                    if (tab === "visao-geral") go("dashboard");
                  }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {NAV_MAIN.filter((d) => !MOBILE_MAIN.includes(d.id)).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => goMobile(d.id)}
                    aria-current={tab === d.id ? "page" : undefined}
                    className={`flex flex-col items-center gap-1.5 rounded-xl px-2 py-3 text-sm font-semibold ${tab === d.id ? "bg-raised text-brand" : "bg-tile text-fg"}`}
                  >
                    <d.Icon className="size-5" aria-hidden />
                    {t(d.label)}
                  </button>
                ))}
              </div>
              <div className="mt-3 space-y-2 border-t border-line pt-3">
                {!browserOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      openOnboarding(0);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-tile px-3 py-2.5 text-sm font-semibold text-fg"
                  >
                    <BookOpen className="size-4" aria-hidden />
                    {t(m.passoAPasso)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => goMobile("config")}
                  aria-current={tab === "config" ? "page" : undefined}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold ${tab === "config" ? "bg-raised text-brand" : "bg-tile text-fg"}`}
                >
                  <Settings className="size-4" aria-hidden />
                  {t(tabDef("config").label)}
                </button>
              </div>
            </motion.nav>
          </motion.div>
        )}
      </AnimatePresence>

      <nav aria-label={t(m.navegacao)} className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-void/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        {MOBILE_MAIN.map((id) => {
          const d = tabDef(id);
          return <MobileTabButton key={id} {...d} label={MOBILE_SHORT[id] ?? d.label} active={tab === id && !moreOpen} onGo={goMobile} />;
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          aria-label={inMore ? `${t(m.mais)} (${t(tabDef(tab).label)})` : t(m.mais)}
          className={`flex flex-col items-center gap-1 pb-1.5 pt-2 text-[11px] font-semibold ${moreOpen || inMore ? "text-brand" : "text-mute"}`}
        >
          <span className="relative">
            <Menu className="size-5" aria-hidden />
            {inMore && <span className="absolute -right-1 -top-0.5 size-2 rounded-full bg-brand" aria-hidden />}
          </span>
          <span>{t(m.mais)}</span>
        </button>
      </nav>
    </MotionConfig>
  );
}
