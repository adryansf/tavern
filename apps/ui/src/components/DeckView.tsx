import { AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  Activity,
  Bot,
  ChevronDown,
  Crosshair,
  Clock,
  Columns2,
  ExternalLink,
  Globe,
  Hand,
  Heart,
  Info,
  Layers,
  LayoutGrid,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  PanelRight,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Sword,
  Rows2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BoostsBar, LocationChip, SESSION_ITEMS, SessionClock } from "@/components/AccountCard";
import { useItemLabel } from "@/lib/lang";
import { AccountDetailModal, type DetailTab } from "@/components/AccountDetailModal";
import { useAccountControl } from "@/components/AccountControl";
import { EquipPopover } from "@/components/EquipPopover";
import { AddAccountDialog } from "@/components/GameSettingsView";
import { LiveModal } from "@/components/LiveModal";
import { OverflowMenu } from "@/components/OverflowMenu";
import { ConnectingPill, LoadBar, Shimmer } from "@/components/Loading";
import { connectPhase, hasNoData } from "@/lib/connecting";
import { StaleChip } from "@/components/StatusPill";
import { Tooltip } from "@/components/Tooltip";
import { XP_MON, XP_TRAINER, xpProgress } from "@/components/XpMeters";
import { ItemSprite, PokemonSprite, ShinyMark } from "@/components/Sprites";
import { Coin } from "@/components/ui";
import { actions, numId } from "@/lib/actions";
import { admin } from "@/lib/admin";
import { automationCount, huntModeLabel, huntModeOf } from "@/lib/automation";
import { useDeckOverlayHidden } from "@/lib/deckOverlay";
import {
  closeDeckAdd,
  openDeckAdd,
  setDeckInspectorOpen,
  setDeckAccountMuted,
  setDeckLayout,
  setDeckMuted,
  setDeckZoom,
  DEFAULT_DECK_ZOOM,
  setFocusedDeckAccount,
  setSelectedDeckAccount,
  toggleDeckInspector,
  toggleFocusAccount,
  triggerDeckReloadAll,
  useDeckState,
  type DeckLayout,
} from "@/lib/deckState";
import { goToTab } from "@/lib/nav";
import { useResourceSnapshot } from "@/lib/resources";
import { accountNumber, useSheet } from "@/lib/sheet";
import { useAccount, useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { isDesktop, type DeckSlotRect, type DeckViewInfo } from "@/lib/transport";
import type { EquippedItem } from "@/lib/types";
import { usePauseToggle } from "@/lib/usePauseToggle";
import { fmtDuration, fmtShort } from "@/lib/utils";
import { msgs, useT, type StrMsg } from "@/lib/i18n";

const dm = msgs({
  grade: { pt: "Grade", en: "Grid", es: "Cuadrícula" },
  colunas: { pt: "Colunas", en: "Columns", es: "Columnas" },
  linhas: { pt: "Linhas", en: "Rows", es: "Filas" },
  foco: { pt: "Foco", en: "Focus", es: "Foco" },
  parcelaTitle: {
    pt: "Parcela estimada do núcleo compartilhado; o renderer do Navegador é medido por processo.",
    en: "Estimated share of the shared core; the Browser renderer is measured per process.",
    es: "Parte estimada del núcleo compartido; el renderer del Navegador se mide por proceso.",
  },
  consumoConta: { pt: "Consumo estimado da conta", en: "Estimated account usage", es: "Consumo estimado de la cuenta" },
  navegador: { pt: "Navegador", en: "Browser", es: "Navegador" },
  conexaoDireta: { pt: "Conexão direta", en: "Direct connection", es: "Conexión directa" },
  equipTitle: {
    pt: "{label}: {name} (×{qty}). Clique para trocar",
    en: "{label}: {name} (×{qty}). Click to change",
    es: "{label}: {name} (×{qty}). Haz clic para cambiar",
  },
  escolher: {
    pt: (v: { label: string }) => `Escolher ${v.label.toLowerCase()}`,
    en: (v: { label: string }) => `Choose ${v.label.toLowerCase()}`,
    es: (v: { label: string }) => `Elegir ${v.label.toLowerCase()}`,
  },
  layoutNav: { pt: "Layout do navegador", en: "Browser layout", es: "Diseño del navegador" },
  zoomJanelas: { pt: "Zoom das janelas do jogo", en: "Game window zoom", es: "Zoom de las ventanas del juego" },
  diminuirZoom: { pt: "Diminuir zoom", en: "Zoom out", es: "Reducir zoom" },
  aumentarZoom: { pt: "Aumentar zoom", en: "Zoom in", es: "Aumentar zoom" },
  zoomFoco: { pt: "No modo Foco o zoom é sempre 100%", en: "In Focus mode the zoom is always 100%", es: "En el modo Foco el zoom siempre es 100%" },
  zoomPadrao: {
    pt: "Zoom das janelas do jogo. Clique para voltar ao padrão ({pct}%).",
    en: "Game window zoom. Click to reset to the default ({pct}%).",
    es: "Zoom de las ventanas del juego. Haz clic para volver al predeterminado ({pct}%).",
  },
  zoomAria: { pt: "Zoom {pct}%. Voltar ao padrão", en: "Zoom {pct}%. Reset to default", es: "Zoom {pct}%. Volver al predeterminado" },
  esconderPainel: { pt: "Esconder o painel lateral da conta", en: "Hide the account side panel", es: "Ocultar el panel lateral de la cuenta" },
  mostrarPainel: { pt: "Mostrar o painel lateral da conta", en: "Show the account side panel", es: "Mostrar el panel lateral de la cuenta" },
  painel: { pt: "Painel", en: "Panel", es: "Panel" },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  maisOpcoes: { pt: "Mais opções do navegador", en: "More browser options", es: "Más opciones del navegador" },
  ativarSomTodas: { pt: "Ativar som de todas", en: "Unmute all", es: "Activar el sonido de todas" },
  silenciarTodas: { pt: "Silenciar todas", en: "Mute all", es: "Silenciar todas" },
  atualizarTodas: { pt: "Atualizar todas as janelas", en: "Reload all windows", es: "Recargar todas las ventanas" },
  emMassa: { pt: "Ações em massa", en: "Bulk actions", es: "Acciones en masa" },
  emMassaHint: {
    pt: "Pausar/retomar todas, enviar ao Centro, equipar ou trocar hunt",
    en: "Pause/resume all, send to the Center, equip or change hunt",
    es: "Pausar/reanudar todas, enviar al Centro, equipar o cambiar hunt",
  },
  consumoCpu: { pt: "Consumo de CPU e memória", en: "CPU and memory usage", es: "Consumo de CPU y memoria" },
  huntN: { pt: "Hunt {name}", en: "Hunt {name}", es: "Hunt {name}" },
  abatesN: { pt: "{n} abates", en: "{n} kills", es: "{n} derrotas" },
  painelDe: { pt: "Painel de {nick}", en: "{nick}'s panel", es: "Panel de {nick}" },
  conectado: { pt: "Conectado", en: "Connected", es: "Conectado" },
  pausado: { pt: "Pausado", en: "Paused", es: "Pausado" },
  offline: { pt: "Offline", en: "Offline", es: "Desconectado" },
  pausada: { pt: "Pausada", en: "Paused", es: "Pausada" },
  somContaLigado: { pt: "Som desta conta ligado", en: "Sound on for this account", es: "Sonido de esta cuenta activado" },
  somLigado: { pt: "Som ligado", en: "Sound on", es: "Sonido activado" },
  huntAtualTitle: { pt: "Hunt atual: {name}", en: "Current hunt: {name}", es: "Hunt actual: {name}" },
  nivelTreinador: { pt: "Nível do treinador", en: "Trainer level", es: "Nivel del entrenador" },
  treinNv: { pt: "Trein. Nv. {n}", en: "Trainer Lv. {n}", es: "Entren. Nv. {n}" },
  pokemonEquipado: { pt: "Pokémon equipado", en: "Equipped Pokémon", es: "Pokémon equipado" },
  nv: { pt: "Nv. {n}", en: "Lv. {n}", es: "Nv. {n}" },
  nvCurto: { pt: "Nv.{n}", en: "Lv.{n}", es: "Nv.{n}" },
  trocandoModo: { pt: "Trocando o modo…", en: "Switching mode…", es: "Cambiando el modo…" },
  modoNavTip: {
    pt: "Navegador: o jogo aparece aqui. Desligue para usar a Conexão direta (mais leve).",
    en: "Browser: the game shows up here. Turn it off to use Direct connection (lighter).",
    es: "Navegador: el juego aparece aquí. Desactívalo para usar la Conexión directa (más ligera).",
  },
  modoDiretaTip: {
    pt: "Conexão direta: mais leve, sem a janela do jogo. Ligue para ver o jogo aqui.",
    en: "Direct connection: lighter, no game window. Turn it on to see the game here.",
    es: "Conexión directa: más ligera, sin la ventana del juego. Actívalo para ver el juego aquí.",
  },
  modoIndisp: {
    pt: "Conexão direta. O modo Navegador não está disponível para esta conta agora.",
    en: "Direct connection. Browser mode isn't available for this account right now.",
    es: "Conexión directa. El modo Navegador no está disponible para esta cuenta ahora.",
  },
  modoNavDe: { pt: "Modo Navegador de {nick}", en: "Browser mode for {nick}", es: "Modo Navegador de {nick}" },
  direta: { pt: "Direta", en: "Direct", es: "Directa" },
  batalhaTip: {
    pt: "Batalha: acompanhar o combate em tempo real",
    en: "Battle: follow the fight in real time",
    es: "Batalla: sigue el combate en tiempo real",
  },
  verBatalhaDe: { pt: "Ver a batalha de {nick}", en: "View {nick}'s battle", es: "Ver la batalla de {nick}" },
  detalhesTip: { pt: "Detalhes e automações", en: "Details and automations", es: "Detalles y automatizaciones" },
  detalhesDe: { pt: "Detalhes de {nick}", en: "{nick}'s details", es: "Detalles de {nick}" },
  ativarSomConta: { pt: "Ativar som desta conta", en: "Unmute this account", es: "Activar el sonido de esta cuenta" },
  silenciarConta: { pt: "Silenciar esta conta", en: "Mute this account", es: "Silenciar esta cuenta" },
  ativarSomDe: { pt: "Ativar som de {nick}", en: "Unmute {nick}", es: "Activar el sonido de {nick}" },
  silenciarDe: { pt: "Silenciar {nick}", en: "Mute {nick}", es: "Silenciar a {nick}" },
  recarregarJogo: { pt: "Recarregar o jogo", en: "Reload the game", es: "Recargar el juego" },
  recarregarDe: { pt: "Recarregar {nick}", en: "Reload {nick}", es: "Recargar {nick}" },
  trazerGrade: { pt: "Trazer de volta para a grade", en: "Bring back to the grid", es: "Traer de vuelta a la cuadrícula" },
  abrirJanela: { pt: "Abrir em janela separada", en: "Open in a separate window", es: "Abrir en una ventana aparte" },
  trazerDe: { pt: "Trazer {nick} de volta", en: "Bring {nick} back", es: "Traer de vuelta a {nick}" },
  abrirJanelaDe: { pt: "Abrir {nick} em janela separada", en: "Open {nick} in a separate window", es: "Abrir {nick} en una ventana aparte" },
  erro: { pt: "Erro: {e}", en: "Error: {e}", es: "Error: {e}" },
  cancelarPausa: { pt: "Cancelar a pausa pedida", en: "Cancel the requested pause", es: "Cancelar la pausa solicitada" },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  autoOffRetomar: {
    pt: "Automação desligada. Clique para retomar a conta e ligar.",
    en: "Automation off. Click to resume the account and turn it on.",
    es: "Automatización desactivada. Haz clic para reanudar la cuenta y activarla.",
  },
  autoOff: {
    pt: "Automação desligada. Clique para ligar.",
    en: "Automation off. Click to turn it on.",
    es: "Automatización desactivada. Haz clic para activarla.",
  },
  autoOn: {
    pt: "Automação ligada. Clique para pausar o bot (a conta continua conectada).",
    en: "Automation on. Click to pause the bot (the account stays connected).",
    es: "Automatización activada. Haz clic para pausar el bot (la cuenta sigue conectada).",
  },
  ativarAutoDe: { pt: "Ativar automação de {nick}", en: "Turn on automation for {nick}", es: "Activar la automatización de {nick}" },
  pausarAutoDe: { pt: "Pausar automação de {nick}", en: "Pause automation for {nick}", es: "Pausar la automatización de {nick}" },
  voltarGrade: { pt: "Voltar para a grade", en: "Back to the grid", es: "Volver a la cuadrícula" },
  ampliarConta: { pt: "Ampliar esta conta", en: "Enlarge this account", es: "Ampliar esta cuenta" },
  voltarGradeDe: { pt: "Voltar {nick} para a grade", en: "Return {nick} to the grid", es: "Devolver a {nick} a la cuadrícula" },
  ampliarDe: { pt: "Ampliar {nick}", en: "Enlarge {nick}", es: "Ampliar a {nick}" },
  indoPausar: { pt: "Indo ao Pokécentro para pausar…", en: "Heading to the Pokémon Center to pause…", es: "Yendo al Centro Pokémon para pausar…" },
  pausadaPokecentro: { pt: "Conta pausada no Pokécentro", en: "Account paused at the Pokémon Center", es: "Cuenta pausada en el Centro Pokémon" },
  aguardandoFim: {
    pt: "Aguardando fim do combate para encerrar a sessão com segurança.",
    en: "Waiting for the battle to end to close the session safely.",
    es: "Esperando a que termine el combate para cerrar la sesión con seguridad.",
  },
  conexaoEncerrada: {
    pt: "A conexão foi encerrada e não tenta reconectar sozinha. Retome quando quiser jogar.",
    en: "The connection was closed and won't try to reconnect on its own. Resume whenever you want to play.",
    es: "La conexión se cerró y no intentará reconectarse sola. Reanúdala cuando quieras jugar.",
  },
  continuarHunt: { pt: "Continuar na hunt", en: "Stay in the hunt", es: "Seguir en la hunt" },
  retomarConta: { pt: "Retomar conta", en: "Resume account", es: "Reanudar cuenta" },
  retomarAtivar: { pt: "Retomar e ativar automação", en: "Resume and turn on automation", es: "Reanudar y activar la automatización" },
  contaBloqueada: { pt: "Conta bloqueada", en: "Account blocked", es: "Cuenta bloqueada" },
  abrirAjustes: { pt: "Abrir Contas e jogo", en: "Open Accounts & game", es: "Abrir Cuentas y juego" },
  janelaDestacada: { pt: "Janela destacada", en: "Popped-out window", es: "Ventana desacoplada" },
  janelaPropria: {
    pt: "Esta conta está rodando em uma janela própria fora da grade.",
    en: "This account is running in its own window outside the grid.",
    es: "Esta cuenta se está ejecutando en su propia ventana fuera de la cuadrícula.",
  },
  trazerVolta: { pt: "Trazer de volta", en: "Bring back", es: "Traer de vuelta" },
  aguardandoReconectar: { pt: "Aguardando para reconectar", en: "Waiting to reconnect", es: "Esperando para reconectar" },
  sessaoOffline: { pt: "Sessão offline", en: "Session offline", es: "Sesión desconectada" },
  reconectando: { pt: "Reconectando…", en: "Reconnecting…", es: "Reconectando…" },
  reconectarAgora: { pt: "Reconectar agora", en: "Reconnect now", es: "Reconectar ahora" },
  ultimoQuadro: { pt: "Último quadro do jogo", en: "Last game frame", es: "Último fotograma del juego" },
  carregandoPokeidle: { pt: "Carregando PokéIdle…", en: "Loading PokéIdle…", es: "Cargando PokéIdle…" },
  exibindoJanela: { pt: "Exibindo janela do jogo…", en: "Showing the game window…", es: "Mostrando la ventana del juego…" },
  autenticando: { pt: "Autenticando no jogo…", en: "Signing in to the game…", es: "Iniciando sesión en el juego…" },
  abrindoNav: { pt: "Abrindo navegador da conta…", en: "Opening the account's browser…", es: "Abriendo el navegador de la cuenta…" },
  modoNavDesktop: {
    pt: "Modo Navegador · a janela do jogo abre no aplicativo de desktop",
    en: "Browser mode · the game window opens in the desktop app",
    es: "Modo Navegador · la ventana del juego se abre en la aplicación de escritorio",
  },
  modoDiretaSemJanela: {
    pt: "Modo Conexão direta · não há janela de navegador aberta",
    en: "Direct connection mode · no browser window is open",
    es: "Modo Conexión directa · no hay ventana de navegador abierta",
  },
  batalha: { pt: "Batalha", en: "Battle", es: "Batalla" },
  mudarDireta: { pt: "Mudar para Conexão direta", en: "Switch to Direct connection", es: "Cambiar a Conexión directa" },
  abrirNoNav: { pt: "Abrir no Navegador", en: "Open in Browser", es: "Abrir en el Navegador" },
  semPokemon: { pt: "Sem Pokémon ativo", en: "No active Pokémon", es: "Sin Pokémon activo" },
  diretaLeve: {
    pt: "Conexão direta · mais leve (sem janela do navegador)",
    en: "Direct connection · lighter (no browser window)",
    es: "Conexión directa · más ligera (sin ventana del navegador)",
  },
  mudarNav: { pt: "Mudar para Navegador", en: "Switch to Browser", es: "Cambiar a Navegador" },
  detalhes: { pt: "Detalhes", en: "Details", es: "Detalles" },
  xpPorHora: { pt: "XP por hora", en: "XP per hour", es: "XP por hora" },
  ouroPorHora: { pt: "Ouro por hora", en: "Gold per hour", es: "Oro por hora" },
  proxima: { pt: "próxima: {name}", en: "next: {name}", es: "siguiente: {name}" },
  abatesHoraTitle: { pt: "Abates por hora nesta hunt", en: "Kills per hour in this hunt", es: "Derrotas por hora en esta hunt" },
  abatesH: { pt: "{n} abates/h", en: "{n} kills/h", es: "{n} derrotas/h" },
  tempoSessao: { pt: "Tempo da sessão", en: "Session time", es: "Tiempo de la sesión" },
  shiniesTitle: {
    pt: "Shinies na sessão: {seen} vistos, {caught} capturados",
    en: "Shinies this session: {seen} seen, {caught} caught",
    es: "Shinies en la sesión: {seen} vistos, {caught} capturados",
  },
  pocao: { pt: "Poção", en: "Potion", es: "Poción" },
  bola: { pt: "Bola", en: "Ball", es: "Ball" },
  revive: { pt: "Revive", en: "Revive", es: "Revivir" },
  configTitle: {
    pt: "Configurar hunt, captura e reposições desta conta",
    en: "Set up hunt, catching and restocking for this account",
    es: "Configurar hunt, captura y reposiciones de esta cuenta",
  },
  pokemonsCapturados: { pt: "Pokémons capturados", en: "Pokémon caught", es: "Pokémon capturados" },
  painelControle: {
    pt: "Painel de controle da conta selecionada",
    en: "Control panel for the selected account",
    es: "Panel de control de la cuenta seleccionada",
  },
  recolherPainel: { pt: "Recolher painel lateral", en: "Collapse side panel", es: "Contraer panel lateral" },
  abrirFicha: { pt: "Abrir ficha de {name}", en: "Open {name}'s sheet", es: "Abrir la ficha de {name}" },
  treinadorNv: { pt: "Treinador Nv. {n}", en: "Trainer Lv. {n}", es: "Entrenador Nv. {n}" },
  aguardandoFimPausar: {
    pt: "Aguardando fim do combate para pausar no Pokécentro.",
    en: "Waiting for the battle to end to pause at the Pokémon Center.",
    es: "Esperando a que termine el combate para pausar en el Centro Pokémon.",
  },
  pausadaDesconectada: {
    pt: "Conta pausada no Pokécentro (desconectada).",
    en: "Account paused at the Pokémon Center (disconnected).",
    es: "Cuenta pausada en el Centro Pokémon (desconectada).",
  },
  autoDesativada: { pt: "Automação desativada.", en: "Automation off.", es: "Automatización desactivada." },
  ativarAutomacao: { pt: "Ativar automação", en: "Turn on automation", es: "Activar automatización" },
  ativarAuto: { pt: "Ativar auto", en: "Auto on", es: "Activar auto" },
  pausarAuto: { pt: "Pausar auto", en: "Pause auto", es: "Pausar auto" },
  recarregar: { pt: "Recarregar", en: "Reload", es: "Recargar" },
  ativarSom: { pt: "Ativar som", en: "Unmute", es: "Activar sonido" },
  silenciar: { pt: "Silenciar", en: "Mute", es: "Silenciar" },
  destacarJanela: { pt: "Destacar janela", en: "Pop out window", es: "Desacoplar ventana" },
  ampliarGrade: { pt: "Ampliar/Grade", en: "Enlarge/Grid", es: "Ampliar/Cuadrícula" },
  faltamTitle: {
    pt: "Faltam {n} XP para o próximo nível",
    en: "{n} XP to the next level",
    es: "Faltan {n} XP para el siguiente nivel",
  },
  faltam: { pt: "{pct}% · faltam {n}", en: "{pct}% · {n} to go", es: "{pct}% · faltan {n}" },
  sessao: { pt: "Sessão", en: "Session", es: "Sesión" },
  shiniesSessao: { pt: "Shinies na sessão", en: "Shinies this session", es: "Shinies en la sesión" },
  vistosCapt: {
    pt: (v: { seen: number; caught: number }) => <>✨ <b className="text-fg">{v.seen}</b> vistos · <b className="text-fg">{v.caught}</b> capturados</>,
    en: (v: { seen: number; caught: number }) => <>✨ <b className="text-fg">{v.seen}</b> seen · <b className="text-fg">{v.caught}</b> caught</>,
    es: (v: { seen: number; caught: number }) => <>✨ <b className="text-fg">{v.seen}</b> vistos · <b className="text-fg">{v.caught}</b> capturados</>,
  },
  capturadosConta: {
    pt: "Pokémons capturados por esta conta",
    en: "Pokémon caught by this account",
    es: "Pokémon capturados por esta cuenta",
  },
  itensEquipados: { pt: "Itens equipados", en: "Equipped items", es: "Objetos equipados" },
  pokebola: { pt: "Pokébola", en: "Poké Ball", es: "Poké Ball" },
  equipe: { pt: "Equipe", en: "Team", es: "Equipo" },
  ativar: { pt: "Ativar", en: "Activate", es: "Activar" },
  huntAutomacao: { pt: "Hunt e automação", en: "Hunt and automation", es: "Hunt y automatización" },
  ativas: { pt: "{on}/{total} ativas", en: "{on}/{total} on", es: "{on}/{total} activas" },
  huntAtual: { pt: "Hunt atual: {name}", en: "Current hunt: {name}", es: "Hunt actual: {name}" },
  proximaFila: { pt: "Próxima: {name} (na fila)", en: "Next: {name} (queued)", es: "Siguiente: {name} (en cola)" },
  configAutomacoes: { pt: "Configurar automações", en: "Set up automations", es: "Configurar automatizaciones" },
  nenhumaConta: { pt: "Nenhuma conta conectada", en: "No accounts connected", es: "Ninguna cuenta conectada" },
  adicioneAte: {
    pt: "Adicione até 4 contas do PokéIdle entrando pelo navegador para acompanhar todas lado a lado aqui ou trocar para Conexão direta depois.",
    en: "Add up to 4 PokéIdle accounts by signing in through the browser to follow them all side by side here, or switch to Direct connection later.",
    es: "Añade hasta 4 cuentas de PokéIdle iniciando sesión desde el navegador para seguirlas todas lado a lado aquí, o cambia a Conexión directa después.",
  },
  adicionarConta: { pt: "Adicionar conta", en: "Add account", es: "Añadir cuenta" },
  contasFoco: { pt: "Contas no foco", en: "Accounts in focus", es: "Cuentas en foco" },
  direto: { pt: "Direto", en: "Direct", es: "Directo" },
});

/** Encurta nomes de fragmento para caber na lista do painel: "Fragmento de Chave" → "Frag. Chave", "Key Fragment" → "Key Frag.". */
const shortItem = (name: string) => name.replace(/^Fragmento de /i, "Frag. ").replace(/ Fragment$/i, " Frag.");

const LAYOUTS: { id: DeckLayout; label: StrMsg; Icon: typeof LayoutGrid }[] = [
  { id: "grid", label: dm.grade, Icon: LayoutGrid },
  { id: "cols", label: dm.colunas, Icon: Columns2 },
  { id: "rows", label: dm.linhas, Icon: Rows2 },
  { id: "focus", label: dm.foco, Icon: Maximize2 },
];

type EquipKind = "ball" | "potion" | "revive";

function AccountResourceUsage({ accountId }: { accountId: string }) {
  const t = useT();
  const snapshot = useResourceSnapshot();
  const usage = snapshot?.games.flatMap((game) => game.accounts).find((account) => account.accountId === accountId);
  if (!usage) return null;
  return (
    <div className="rounded-well border border-line bg-tile px-2.5 py-2" title={t(dm.parcelaTitle)}>
      <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-mute">
        <span>{t(dm.consumoConta)}</span><span>{usage.mode === "browser" ? t(dm.navegador) : t(dm.conexaoDireta)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div><span className="text-mute">CPU </span><span className="tnum font-semibold text-fg">{usage.cpuPercent.toFixed(1)}%</span></div>
        <div><span className="text-mute">RAM </span><span className="tnum font-semibold text-fg">{usage.memoryMb >= 1024 ? `${(usage.memoryMb / 1024).toFixed(1)} GB` : `${Math.round(usage.memoryMb)} MB`}</span></div>
      </div>
    </div>
  );
}

function hpColor(pct: number) {
  return pct > 50 ? "#5fd6a4" : pct > 20 ? "#ffc857" : "#ff7a59";
}

function MiniEquipButton({
  item,
  label,
  onPress,
}: {
  item?: EquippedItem | null;
  label: string;
  onPress?: (el: HTMLElement) => void;
}) {
  const t = useT();
  return (
    <button
      type="button"
      disabled={!onPress}
      onClick={(e) => {
        e.stopPropagation();
        onPress?.(e.currentTarget);
      }}
      title={item ? t(dm.equipTitle, { label, name: item.name, qty: item.qty }) : t(dm.escolher, { label })}
      className="inline-flex h-6 items-center gap-1 rounded-full bg-tile px-1.5 text-[11px] font-medium text-fg transition-colors enabled:hover:bg-raised disabled:opacity-50"
    >
      <ItemSprite icon={item?.icon} size={14} alt="" />
      <span className="tnum">{item ? `×${fmtShort(item.qty)}` : "—"}</span>
    </button>
  );
}

/** Barra de ferramentas do Deck de contas (renderizada na barra superior quando a aba Navegador está aberta). */
/** Largura real de um elemento (a janela de cada conta varia com o layout, não com a tela). */
function useElementWidth<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w] as const;
}

function useMinWidth(px: number) {
  const q = `(min-width: ${px}px)`;
  const [ok, setOk] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setOk(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [q]);
  return ok;
}

export function DeckToolbar({ onOpenBulk, onOpenResources }: { onOpenBulk?: () => void; onOpenResources?: () => void }) {
  const t = useT();
  const ids = useAccountIds();
  const state = useDeckState();
  const effectiveZoom = state.layout === "focus" ? 1 : state.zoom;
  const pct = Math.round(effectiveZoom * 100);
  const deck = window.tavern?.deck;

  const isWide = useMinWidth(1024); // o painel lateral só existe a partir de 1024px

  const toggleAllMute = () => {
    const next = !state.muted;
    setDeckMuted(next);
    for (const id of ids) setDeckAccountMuted(id, next);
    void deck?.setAllMuted(next);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      <div className="flex items-center rounded-lg border border-line bg-surface p-0.5" role="group" aria-label={t(dm.layoutNav)}>
        {LAYOUTS.map(({ id, label, Icon }) => {
          const on = state.layout === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setDeckLayout(id)}
              aria-pressed={on}
              title={t(label)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors ${
                on ? "bg-brand text-void font-semibold" : "text-mute hover:bg-tile hover:text-fg"
              }`}
            >
              <Icon className="size-3.5" aria-hidden />
              <span className="hidden lg:inline">{t(label)}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center rounded-lg border border-line bg-surface p-0.5" role="group" aria-label={t(dm.zoomJanelas)}>
        <Tooltip label={t(dm.diminuirZoom)}>
          <button
            type="button"
            className="inline-flex size-8 items-center justify-center rounded-md text-sm font-bold text-mute hover:bg-tile hover:text-fg disabled:opacity-40"
            disabled={state.layout === "focus" || state.zoom <= 0.5}
            onClick={() => setDeckZoom(state.zoom - 0.1)}
            aria-label={t(dm.diminuirZoom)}
          >
            −
          </button>
        </Tooltip>
        <Tooltip
          label={
            state.layout === "focus"
              ? t(dm.zoomFoco)
              : t(dm.zoomPadrao, { pct: Math.round(DEFAULT_DECK_ZOOM * 100) })
          }
        >
          <button
            type="button"
            className="tnum inline-flex h-8 min-w-12 items-center justify-center rounded-md px-1.5 text-xs font-medium text-fg hover:bg-tile disabled:opacity-60"
            disabled={state.layout === "focus"}
            onClick={() => setDeckZoom(DEFAULT_DECK_ZOOM)}
            aria-label={t(dm.zoomAria, { pct })}
          >
            {pct}%
          </button>
        </Tooltip>
        <Tooltip label={t(dm.aumentarZoom)}>
          <button
            type="button"
            className="inline-flex size-8 items-center justify-center rounded-md text-sm font-bold text-mute hover:bg-tile hover:text-fg disabled:opacity-40"
            disabled={state.layout === "focus" || state.zoom >= 1.5}
            onClick={() => setDeckZoom(state.zoom + 0.1)}
            aria-label={t(dm.aumentarZoom)}
          >
            +
          </button>
        </Tooltip>
      </div>

      {isWide && ids.length > 0 && (
        <button
          type="button"
          className={`btn ${state.inspectorOpen ? "!border-brand/60 !bg-brand/10 !text-brand" : ""}`}
          aria-pressed={state.inspectorOpen}
          onClick={toggleDeckInspector}
          title={state.inspectorOpen ? t(dm.esconderPainel) : t(dm.mostrarPainel)}
        >
          <PanelRight className="size-4" aria-hidden />
          <span className="hidden xl:inline">{t(dm.painel)}</span>
        </button>
      )}

      {ids.length < 4 && (
        <button type="button" className="btn" data-active="true" onClick={openDeckAdd}>
          <Plus className="size-4" aria-hidden />
          <span className="hidden sm:inline">{t(dm.conta)}</span>
        </button>
      )}

      <OverflowMenu
        label={t(dm.maisOpcoes)}
        items={[
          {
            icon: state.muted ? VolumeX : Volume2,
            label: state.muted ? t(dm.ativarSomTodas) : t(dm.silenciarTodas),
            active: !state.muted,
            onSelect: toggleAllMute,
          },
          { icon: RotateCw, label: t(dm.atualizarTodas), onSelect: triggerDeckReloadAll },
          onOpenBulk && ids.length > 0 && { icon: Layers, label: t(dm.emMassa), hint: t(dm.emMassaHint), onSelect: onOpenBulk },
          onOpenResources && isDesktop() && { icon: Activity, label: t(dm.consumoCpu), onSelect: onOpenResources },
        ]}
      />
    </div>
  );
}

interface DeckPaneProps {
  accId: string;
  viewInfo?: DeckViewInfo;
  overlayHidden: boolean;
  focused: boolean;
  selected: boolean;
  compact: boolean;
  tight: boolean;
  /** Painel lateral aberto e visível: ele já tem todas as ações da conta, então a janela não mostra o "⋯". */
  inspectorVisible: boolean;
  setSlotRef: (el: HTMLDivElement | null) => void;
  onSelect: () => void;
  onOpenDetails: (tab?: DetailTab) => void;
  onOpenLive: () => void;
  onOpenEquip: (kind: EquipKind, anchor: DOMRect) => void;
}

function DeckPane({
  accId,
  viewInfo,
  overlayHidden,
  focused,
  selected,
  compact,
  tight,
  inspectorVisible,
  setSlotRef,
  onSelect,
  onOpenDetails,
  onOpenLive,
  onOpenEquip,
}: DeckPaneProps) {
  const t = useT();
  const acc = useAccount(accId);
  const ctrl = useAccountControl(accId);
  const pause = usePauseToggle(accId);
  const [restarting, setRestarting] = useState(false);
  const [paneRef, paneW] = useElementWidth<HTMLElement>();
  const deck = window.tavern?.deck;
  const desktop = isDesktop();

  if (!acc) return null;

  const isBrowser = acc.control?.mode === "browser";
  const pk = acc.pokemon;
  const hpPct = pk && pk.maxHp > 0 ? Math.max(0, Math.min(100, (pk.hp / pk.maxHp) * 100)) : 0;
  const phase = connectPhase(acc);
  const noData = hasNoData(acc);
  const muted = viewInfo?.muted ?? true;
  const detached = Boolean(viewInfo?.detached);
  const autoCount = automationCount(acc.automation);
  const options = acc.equipped?.options;
  const iconBtnSz = compact ? "size-6" : "size-7";
  const barBtnH = compact ? "h-6 px-1.5" : "h-7 px-2";
  const paneIconBtn = `inline-flex ${iconBtnSz} items-center justify-center rounded-md text-mute transition-colors hover:bg-tile hover:text-fg`;

  // Quanto sobra para dados em cada faixa, descontando os botões; cada dado só entra se couber inteiro.
  const headFree = paneW - (inspectorVisible ? 200 : compact ? 330 : 470);
  const footFree = paneW - (tight ? 80 : 270);
  const inHunt = Boolean(acc.hunt) && (!acc.location || acc.location.inHunt);
  const killsPerHour = inHunt && acc.hunt!.minutes >= 1 ? Math.round(acc.hunt!.kills / (acc.hunt!.minutes / 60)) : null;
  const sh = acc.session?.shinies;
  // Sem a tela do jogo, o corpo da janela mostra o Pokémon (nome, nível, HP): aí cabeçalho e rodapé não repetem.
  const bodyShowsMon = !acc.paused && !acc.blocked && (!isBrowser || (!detached && !desktop));
  // Cada dado aparece uma vez só por janela: mapa e hunt no cabeçalho; o que não couber lá desce para o rodapé.
  const mapHead = Boolean(acc.location || acc.map) && headFree > 190;
  const huntHead = !noData && inHunt && Boolean(acc.huntName) && headFree > 280;
  const footPlace = [
    !mapHead && (acc.location && acc.location.kind !== "hunt" ? acc.location.label : acc.map?.label),
    !huntHead && inHunt && acc.huntName && t(dm.huntN, { name: acc.huntName }),
    inHunt && fmtDuration(acc.hunt!.minutes),
    inHunt && acc.hunt!.kills > 0 && t(dm.abatesN, { n: fmtShort(acc.hunt!.kills) }),
  ]
    .filter(Boolean)
    .join(" · ");

  const reconnectNow = () => {
    if (restarting) return;
    setRestarting(true);
    void admin.restart(numId(accId)).finally(() => setRestarting(false));
  };

  return (
    <section
      ref={paneRef}
      aria-label={t(dm.painelDe, { nick: acc.nick })}
      onMouseDown={onSelect}
      aria-busy={phase ? true : undefined}
      className={`relative flex min-h-[260px] flex-col overflow-hidden rounded-card border bg-surface transition-colors ${
        selected ? "border-brand/50" : "border-line"
      }`}
    >
      {/* Cabeçalho compacto com controles principais e duplo-clique para focar */}
      <header
        onDoubleClick={() => toggleFocusAccount(accId)}
        className="flex min-h-10 shrink-0 items-center justify-between gap-2 border-b border-line bg-void/60 px-2.5 py-1.5 select-none"
      >
        {phase && <LoadBar />}
        <div className="flex min-w-0 items-center gap-1.5">
          {phase ? (
            <Loader2 className="size-3 shrink-0 animate-spin text-info" aria-label={phase} />
          ) : (
            <span
              className={`size-2 shrink-0 rounded-full ${
                acc.status === "online" ? "bg-success" : acc.status === "paused_cooldown" ? "bg-warning" : "bg-danger"
              }`}
              title={acc.status === "online" ? t(dm.conectado) : acc.status === "paused_cooldown" ? t(dm.pausado) : t(dm.offline)}
            />
          )}
          {/* O nome não encolhe: os selos e chips ao lado é que somem quando falta espaço. */}
          <span className="max-w-[14rem] shrink-0 truncate font-display text-sm font-bold text-fg">{acc.nick}</span>
          {phase && headFree > 90 && <span className="shrink-0 whitespace-nowrap text-xs font-medium text-info">{phase}</span>}
          {acc.stale && headFree > 330 && <StaleChip at={acc.staleAt} />}
          {acc.paused && !compact && (
            <span className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
              {t(dm.pausada)}
            </span>
          )}
          {isBrowser && !muted && inspectorVisible && (
            <span className="shrink-0 text-brand" title={t(dm.somContaLigado)}>
              <Volume2 className="size-3.5" aria-label={t(dm.somLigado)} />
            </span>
          )}
          {acc.vip && headFree > 60 && (
            <span className="shrink-0 rounded-full bg-brand/10 px-1.5 py-0.5 text-[10px] font-semibold text-brand">VIP</span>
          )}
          {mapHead && (
            <span className="flex min-w-0 shrink">
              <LocationChip location={acc.location} map={acc.map} />
            </span>
          )}
          {huntHead && (
            <span className="flex min-w-0 shrink items-center gap-1 whitespace-nowrap text-xs text-mute" title={t(dm.huntAtualTitle, { name: acc.huntName })}>
              <Crosshair className="size-3 shrink-0" aria-hidden />
              <span className="truncate font-medium text-fg">{acc.huntName}</span>
            </span>
          )}
          {!noData && headFree > 400 && (
            <span className="tnum shrink-0 whitespace-nowrap text-xs text-mute" title={t(dm.nivelTreinador)}>
              {t(dm.treinNv, { n: fmtShort(acc.level) })}
            </span>
          )}
          {!noData && pk && !bodyShowsMon && headFree > 520 && (
            <span className="tnum flex min-w-0 shrink items-center gap-1 whitespace-nowrap text-xs text-mute" title={t(dm.pokemonEquipado)}>
              <span aria-hidden>·</span>
              <span className="truncate">{pk.name}</span>
              {pk.level != null && <span className="shrink-0">{t(dm.nv, { n: fmtShort(pk.level) })}</span>}
              {pk.shiny && <ShinyMark />}
            </span>
          )}
        </div>

        <div className={`flex shrink-0 items-center ${compact ? "gap-0.5" : "gap-1"}`} onDoubleClick={(e) => e.stopPropagation()}>
          {/* Com o painel lateral aberto ele já tem estas ações; sem ele, ficam aqui como ícones com dica. */}
          {!inspectorVisible && (
            <>
              <Tooltip
                label={
                  ctrl.busy === "browser"
                    ? t(dm.trocandoModo)
                    : isBrowser
                      ? t(dm.modoNavTip)
                      : ctrl.canUseBrowser
                        ? t(dm.modoDiretaTip)
                        : t(dm.modoIndisp)
                }
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={isBrowser}
                  aria-label={t(dm.modoNavDe, { nick: acc.nick })}
                  disabled={ctrl.busy === "browser" || (!isBrowser && !ctrl.canUseBrowser)}
                  onClick={() => void ctrl.switchMode(isBrowser ? "direct" : "browser")}
                  className={`inline-flex ${barBtnH} items-center gap-1.5 rounded-md text-xs font-medium text-fg transition-colors hover:bg-tile disabled:opacity-50`}
                >
                  {!compact && <span className={isBrowser ? "text-fg" : "text-mute"}>{isBrowser ? t(dm.navegador) : t(dm.direta)}</span>}
                  <span
                    aria-hidden
                    className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${isBrowser ? "bg-info" : "bg-line-strong"}`}
                  >
                    {ctrl.busy === "browser" ? (
                      <Loader2 className="mx-auto size-3 animate-spin text-void" />
                    ) : (
                      <span className={`absolute size-3 rounded-full bg-fg shadow transition-transform ${isBrowser ? "translate-x-3.5" : "translate-x-0.5"}`} />
                    )}
                  </span>
                </button>
              </Tooltip>

              <Tooltip label={t(dm.batalhaTip)}>
                <button type="button" onClick={onOpenLive} aria-label={t(dm.verBatalhaDe, { nick: acc.nick })} className={paneIconBtn}>
                  <Sword className={`size-3.5 ${acc.status === "online" ? "text-danger" : ""}`} aria-hidden />
                </button>
              </Tooltip>
              <Tooltip label={t(dm.detalhesTip)}>
                <button type="button" onClick={() => onOpenDetails("geral")} aria-label={t(dm.detalhesDe, { nick: acc.nick })} className={paneIconBtn}>
                  <Info className="size-3.5" aria-hidden />
                </button>
              </Tooltip>

              {isBrowser && desktop && deck && (
                <>
                  <Tooltip label={muted ? t(dm.ativarSomConta) : t(dm.silenciarConta)}>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !muted;
                        setDeckAccountMuted(accId, next);
                        void deck.setMuted(accId, next);
                      }}
                      aria-label={muted ? t(dm.ativarSomDe, { nick: acc.nick }) : t(dm.silenciarDe, { nick: acc.nick })}
                      aria-pressed={!muted}
                      className={`${paneIconBtn} ${muted ? "" : "!bg-brand/15 !text-brand"}`}
                    >
                      {muted ? <VolumeX className="size-3.5" aria-hidden /> : <Volume2 className="size-3.5" aria-hidden />}
                    </button>
                  </Tooltip>
                  <Tooltip label={t(dm.recarregarJogo)}>
                    <button type="button" onClick={() => void deck.reload(accId)} aria-label={t(dm.recarregarDe, { nick: acc.nick })} className={paneIconBtn}>
                      <RotateCw className="size-3.5" aria-hidden />
                    </button>
                  </Tooltip>
                  {!compact && (
                    <Tooltip label={detached ? t(dm.trazerGrade) : t(dm.abrirJanela)}>
                      <button
                        type="button"
                        onClick={() => void (detached ? deck.redock(accId) : deck.detach(accId))}
                        aria-label={detached ? t(dm.trazerDe, { nick: acc.nick }) : t(dm.abrirJanelaDe, { nick: acc.nick })}
                        aria-pressed={detached}
                        className={`${paneIconBtn} ${detached ? "!bg-info/15 !text-info" : ""}`}
                      >
                        {detached ? <PictureInPicture2 className="size-3.5" aria-hidden /> : <ExternalLink className="size-3.5" aria-hidden />}
                      </button>
                    </Tooltip>
                  )}
                </>
              )}
              <span className="mx-0.5 h-4 w-px bg-line" aria-hidden />
            </>
          )}

          {/* Pausar / Retomar conta */}
          <Tooltip label={pause.error ? t(dm.erro, { e: pause.error }) : pause.pending ? t(dm.cancelarPausa) : pause.title}>
            <button
              type="button"
              disabled={pause.busy}
              onClick={() => void pause.toggle()}
              aria-label={`${pause.label} ${acc.nick}`}
              className={`inline-flex ${tight ? iconBtnSz : barBtnH} items-center justify-center gap-1 rounded-md text-xs font-medium transition-colors disabled:opacity-50 ${
                acc.paused ? "bg-success/15 text-success hover:bg-success/25" : "text-mute hover:bg-tile hover:text-fg"
              }`}
            >
              {acc.paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
              {!tight && <span className="hidden md:inline">{pause.pending ? t(dm.cancelar) : pause.label}</span>}
            </button>
          </Tooltip>

          {/* Ligar / pausar automação (se a conta estiver pausada e clicar para ativar, retoma junto) */}
          <Tooltip
            label={
              ctrl.paused
                ? acc.paused
                  ? t(dm.autoOffRetomar)
                  : t(dm.autoOff)
                : t(dm.autoOn)
            }
          >
            <button
              type="button"
              disabled={ctrl.busy === "automation"}
              onClick={() => void ctrl.toggleAutomation()}
              aria-label={ctrl.paused ? t(dm.ativarAutoDe, { nick: acc.nick }) : t(dm.pausarAutoDe, { nick: acc.nick })}
              className={`inline-flex ${compact ? iconBtnSz : barBtnH} items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors disabled:opacity-50 ${
                ctrl.paused ? "bg-brand/15 text-brand hover:bg-brand/25" : "bg-success/15 text-success hover:bg-success/25"
              }`}
            >
              {ctrl.busy === "automation" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Bot className="size-3.5" aria-hidden />}
              {!compact && <span>{ctrl.paused ? "OFF" : "ON"}</span>}
            </button>
          </Tooltip>

          <Tooltip label={focused ? t(dm.voltarGrade) : t(dm.ampliarConta)}>
            <button
              type="button"
              onClick={() => toggleFocusAccount(accId)}
              aria-label={focused ? t(dm.voltarGradeDe, { nick: acc.nick }) : t(dm.ampliarDe, { nick: acc.nick })}
              className={`${paneIconBtn} ${focused ? "!bg-brand/15 !text-brand" : ""}`}
            >
              {focused ? <Minimize2 className="size-3.5" aria-hidden /> : <Maximize2 className="size-3.5" aria-hidden />}
            </button>
          </Tooltip>
        </div>
      </header>

      {/* Corpo do painel */}
      <div className="relative flex min-h-0 flex-1 flex-col bg-void">
        {isBrowser ? (
          acc.paused ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
              <Pause className="size-7 text-warning" aria-hidden />
              <div className="max-w-sm">
                <p className="text-sm font-semibold text-fg">
                  {acc.farmPausePending ? t(dm.indoPausar) : t(dm.pausadaPokecentro)}
                </p>
                <p className="mt-1 text-xs text-mute">
                  {acc.farmPausePending
                    ? t(dm.aguardandoFim)
                    : t(dm.conexaoEncerrada)}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  disabled={pause.busy}
                  onClick={() => void pause.setPaused(false)}
                  className="btn border-transparent bg-success/15 text-xs text-success hover:bg-success/25"
                >
                  <Play className="size-3.5" aria-hidden />
                  {pause.pending ? t(dm.continuarHunt) : t(dm.retomarConta)}
                </button>
                {ctrl.paused && (
                  <button
                    type="button"
                    disabled={ctrl.busy === "automation"}
                    onClick={() => void ctrl.toggleAutomation()}
                    className="btn text-xs"
                    data-active="true"
                  >
                    <Bot className="size-3.5" aria-hidden />
                    {t(dm.retomarAtivar)}
                  </button>
                )}
                {acc.farmPausePending && (acc.escapeRopes ?? 0) > 0 && (
                  <button
                    type="button"
                    disabled={pause.busy}
                    onClick={() => void pause.setPaused(true, "rope")}
                    className="btn text-xs"
                  >
                    Rope (×{acc.escapeRopes})
                  </button>
                )}
              </div>
              {pause.error && <p className="text-xs text-danger">{pause.error}</p>}
            </div>
          ) : acc.blocked ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
              <AlertTriangle className="size-7 text-danger" aria-hidden />
              <div className="max-w-sm">
                <p className="text-sm font-semibold text-fg">{t(dm.contaBloqueada)}</p>
                <p className="mt-1 text-xs text-mute">{acc.blocked.detail}</p>
              </div>
              <button type="button" className="btn text-xs" onClick={() => goToTab("ajustes")}>
                {t(dm.abrirAjustes)}
              </button>
            </div>
          ) : detached ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <PictureInPicture2 className="size-8 text-info" aria-hidden />
              <div>
                <p className="text-sm font-semibold text-fg">{t(dm.janelaDestacada)}</p>
                <p className="mt-0.5 text-xs text-mute">{t(dm.janelaPropria)}</p>
              </div>
              <button type="button" className="btn" onClick={() => void deck?.redock(accId)}>
                {t(dm.trazerVolta)}
              </button>
            </div>
          ) : desktop && isBrowser ? (
            !viewInfo && (acc.status === "paused_cooldown" || (acc.status === "offline" && acc.lastReason)) ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
                <AlertTriangle className="size-7 text-warning" aria-hidden />
                <div className="max-w-sm">
                  <p className="text-sm font-semibold text-fg">
                    {acc.status === "paused_cooldown" ? t(dm.aguardandoReconectar) : t(dm.sessaoOffline)}
                  </p>
                  <p className="mt-1 text-xs text-mute">{acc.lastReason}</p>
                </div>
                <button type="button" disabled={restarting} onClick={reconnectNow} className="btn text-xs" data-active="true">
                  <RefreshCw className={`size-3.5 ${restarting ? "animate-spin" : ""}`} aria-hidden />
                  {restarting ? t(dm.reconectando) : t(dm.reconectarAgora)}
                </button>
              </div>
            ) : (
              <div ref={setSlotRef} className="relative size-full flex-1 bg-void">
                {overlayHidden && viewInfo?.previewDataUrl ? (
                  <img className="absolute inset-0 size-full object-cover" src={viewInfo.previewDataUrl} alt={t(dm.ultimoQuadro)} />
                ) : (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-mute">
                    <Loader2 className={`size-5 ${viewInfo ? "animate-spin text-brand" : "animate-spin text-mute"}`} aria-hidden />
                    <span className="text-xs">
                      {viewInfo?.loading
                        ? t(dm.carregandoPokeidle)
                        : viewInfo
                          ? acc.status === "online"
                            ? t(dm.exibindoJanela)
                            : t(dm.autenticando)
                          : t(dm.abrindoNav)}
                    </span>
                  </div>
                )}
              </div>
            )
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-gradient-to-b from-tile/50 to-void p-5 text-center">
              <div className="flex items-center gap-3">
                <div className="flex size-14 items-center justify-center rounded-full bg-surface">
                  <PokemonSprite looktype={pk?.looktype} species={pk?.speciesId} size={46} shiny={pk?.shiny} />
                </div>
                <div className="text-left">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                    <span>{pk?.name ?? "PokéIdle"}</span>
                    {pk?.shiny && <ShinyMark />}
                    {pk?.level != null && <span className="tnum text-xs text-mute">{t(dm.nv, { n: fmtShort(pk.level) })}</span>}
                  </div>
                  {pk && pk.maxHp > 0 && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 w-32 overflow-hidden rounded-full bg-tile">
                        <div className="h-full rounded-full" style={{ width: `${hpPct}%`, background: hpColor(hpPct) }} />
                      </div>
                      <span className="tnum text-xs text-mute">{Math.round(hpPct)}%</span>
                    </div>
                  )}
                </div>
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${isBrowser ? "bg-info/10 text-info" : "bg-brand/10 text-brand"}`}>
                {isBrowser ? <Monitor className="size-3.5" aria-hidden /> : <Globe className="size-3.5" aria-hidden />}
                {isBrowser
                  ? t(dm.modoNavDesktop)
                  : t(dm.modoDiretaSemJanela)}
              </span>
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" className="btn text-xs" onClick={onOpenLive}>
                  <Sword className="size-3.5 text-danger" aria-hidden />
                  {t(dm.batalha)}
                </button>
                <button
                  type="button"
                  disabled={ctrl.busy === "browser"}
                  onClick={() => void ctrl.switchMode(isBrowser ? "direct" : "browser")}
                  className="btn text-xs"
                >
                  {isBrowser ? <Globe className="size-3.5" aria-hidden /> : <Monitor className="size-3.5" aria-hidden />}
                  {isBrowser ? t(dm.mudarDireta) : t(dm.abrirNoNav)}
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-surface/40 p-5 text-center">
            <div className="flex items-center gap-3">
              <div className="flex size-14 items-center justify-center rounded-full bg-tile">
                <PokemonSprite looktype={pk?.looktype} species={pk?.speciesId} size={46} shiny={pk?.shiny} />
              </div>
              <div className="text-left">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                  <span>{pk?.name ?? t(dm.semPokemon)}</span>
                  {pk?.shiny && <ShinyMark />}
                  {pk?.level != null && <span className="tnum text-xs text-mute">{t(dm.nv, { n: fmtShort(pk.level) })}</span>}
                </div>
                {pk && pk.maxHp > 0 && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 w-32 overflow-hidden rounded-full bg-tile">
                      <div className="h-full rounded-full" style={{ width: `${hpPct}%`, background: hpColor(hpPct) }} />
                    </div>
                    <span className="tnum text-xs text-mute">{Math.round(hpPct)}%</span>
                  </div>
                )}
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-tile px-2.5 py-1 text-xs font-medium text-mute">
              <Globe className="size-3.5" aria-hidden />
              {t(dm.diretaLeve)}
            </span>
            <div className="flex flex-wrap justify-center gap-2">
              {ctrl.canUseBrowser && (
                <button
                  type="button"
                  disabled={ctrl.busy === "browser"}
                  onClick={() => void ctrl.switchMode("browser")}
                  className="btn text-xs"
                  data-active="true"
                >
                  {ctrl.busy === "browser" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Monitor className="size-3.5" aria-hidden />}
                  {t(dm.mudarNav)}
                </button>
              )}
              <button type="button" className="btn text-xs" onClick={() => onOpenDetails("geral")}>
                {t(dm.detalhes)}
              </button>
              <button type="button" className="btn text-xs" onClick={onOpenLive}>
                <Sword className="size-3.5 text-danger" aria-hidden />
                {t(dm.batalha)}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Faixa compacta de rodapé em linha única (fora da área da WebContentsView) */}
      <footer className="flex h-8 shrink-0 flex-nowrap items-center justify-between gap-2 overflow-hidden border-t border-line bg-void/50 px-2.5 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          {noData && (
            <span className="flex flex-1 items-center gap-2" aria-hidden>
              <Shimmer className="size-4 !rounded-full" />
              <Shimmer className="h-2.5 w-14" />
              <Shimmer className="h-2.5 w-20" />
              <Shimmer className="h-2.5 w-28" />
            </span>
          )}
          {!noData && !bodyShowsMon && <PokemonSprite looktype={pk?.looktype} species={pk?.speciesId} size={18} shiny={pk?.shiny} />}
          {!noData && !bodyShowsMon && pk && pk.maxHp > 0 && (
            <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <div className="h-1.5 w-12 overflow-hidden rounded-full bg-tile sm:w-14">
                <div className="h-full rounded-full" style={{ width: `${hpPct}%`, background: hpColor(hpPct) }} />
              </div>
              <span className="tnum text-[11px] text-mute">{Math.round(hpPct)}%</span>
            </div>
          )}
          {!noData && footFree > 170 && (
            <span className="tnum shrink-0 whitespace-nowrap text-[11px] text-success" title={t(dm.xpPorHora)}>+{fmtShort(acc.xpPerHour)} XP/h</span>
          )}
          {!noData && footFree > 250 && (
            <span className="tnum shrink-0 whitespace-nowrap text-[11px] text-coin" title={t(dm.ouroPorHora)}>+{fmtShort(acc.goldPerHour)}/h</span>
          )}
          {!noData && (footPlace || acc.huntPending) && footFree > 330 && (
            <span className="min-w-0 truncate text-[11px] text-mute" title={[footPlace, acc.huntPending && t(dm.proxima, { name: acc.huntPending.name })].filter(Boolean).join(" · ")}>
              {footPlace && <>· {footPlace}</>}
              {acc.huntPending && <span className="text-brand"> → {acc.huntPending.name}</span>}
            </span>
          )}
          {!noData && killsPerHour != null && footFree > 450 && (
            <span className="tnum shrink-0 whitespace-nowrap text-[11px] text-fg" title={t(dm.abatesHoraTitle)}>{t(dm.abatesH, { n: fmtShort(killsPerHour) })}</span>
          )}
          {!noData && acc.session?.startedAt && footFree > 560 && (
            <span className="tnum inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] text-mute" title={t(dm.tempoSessao)}>
              <Clock className="size-3" aria-hidden />
              <SessionClock startedAt={acc.session.startedAt} />
            </span>
          )}
          {!noData && sh && sh.seen + sh.captured > 0 && footFree > 650 && (
            <span className="tnum shrink-0 whitespace-nowrap text-[11px] text-brand" title={t(dm.shiniesTitle, { seen: sh.seen, caught: sh.captured })}>
              ✨ {sh.captured}/{sh.seen}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!tight && (
            <>
              <MiniEquipButton
                item={acc.equipped?.potion}
                label={t(dm.pocao)}
                onPress={options ? (el) => onOpenEquip("potion", el.getBoundingClientRect()) : undefined}
              />
              <MiniEquipButton
                item={acc.equipped?.ball}
                label={t(dm.bola)}
                onPress={options ? (el) => onOpenEquip("ball", el.getBoundingClientRect()) : undefined}
              />
              <MiniEquipButton
                item={acc.equipped?.revive}
                label={t(dm.revive)}
                onPress={options?.revive ? (el) => onOpenEquip("revive", el.getBoundingClientRect()) : undefined}
              />
            </>
          )}
          <button
            type="button"
            onClick={() => onOpenDetails("automacao")}
            title={t(dm.configTitle)}
            className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-tile px-2 text-[11px] font-medium text-mute transition-colors hover:bg-raised hover:text-fg"
          >
            <Bot className="size-3" aria-hidden />
            <span className="tnum">{autoCount.on}/{autoCount.total}</span>
          </button>
          {acc.captured && footFree > 760 && (
            <span className="tnum shrink-0 whitespace-nowrap text-[11px] text-mute" title={t(dm.pokemonsCapturados)}>
              {fmtShort(acc.captured.total)} Pokémons{acc.captured.shiny ? ` · ${acc.captured.shiny} shiny` : ""}
            </span>
          )}
        </div>
      </footer>
    </section>
  );
}

/** Painel lateral acoplado à direita da grade (empurra a grade via flex; a WebContentsView acompanha pelo ResizeObserver). */
function DeckInspector({
  ids,
  selectedId,
  viewsMap,
  onSelectAccount,
  onOpenDetails,
  onOpenLive,
  onOpenEquip,
}: {
  ids: string[];
  selectedId: string;
  viewsMap: Record<string, DeckViewInfo | undefined>;
  onSelectAccount: (id: string) => void;
  onOpenDetails: (id: string, tab: DetailTab) => void;
  onOpenLive: (id: string) => void;
  onOpenEquip: (id: string, kind: EquipKind, anchor: DOMRect) => void;
}) {
  const t = useT();
  const itemLabel = useItemLabel();
  const acc = useAccount(selectedId);
  const ctrl = useAccountControl(selectedId);
  const pause = usePauseToggle(selectedId);
  const openSheet = useSheet();
  const [teamBusy, setTeamBusy] = useState<number | null>(null);
  const deck = window.tavern?.deck;
  const desktop = isDesktop();

  if (!acc) return null;

  const isBrowser = acc.control?.mode === "browser";
  const viewInfo = viewsMap[selectedId];
  const muted = viewInfo?.muted ?? true;
  const detached = Boolean(viewInfo?.detached);
  const pk = acc.pokemon;
  const hpPct = pk && pk.maxHp > 0 ? Math.max(0, Math.min(100, (pk.hp / pk.maxHp) * 100)) : 0;
  const autoCount = automationCount(acc.automation);
  const options = acc.equipped?.options;

  return (
    <aside
      aria-label={t(dm.painelControle)}
      className="hidden w-[276px] shrink-0 flex-col gap-3 overflow-y-auto rounded-card border border-line bg-surface p-3 lg:flex 2xl:w-80"
    >
      {/* Seletor rápido de conta + fechar */}
      <div className="flex items-center gap-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap gap-1">
          {ids.map((id) => (
            <AccountChip key={id} id={id} active={id === selectedId} onSelect={onSelectAccount} />
          ))}
        </div>
        <button
          type="button"
          onClick={() => setDeckInspectorOpen(false)}
          title={t(dm.recolherPainel)}
          aria-label={t(dm.recolherPainel)}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-mute hover:bg-tile hover:text-fg"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      {/* Cabeçalho da conta */}
      <div className="flex items-center gap-2.5 border-t border-line pt-3">
        <button
          type="button"
          disabled={!pk?.id}
          onClick={(e) => pk?.id && openSheet({ kind: "own", account: accountNumber(selectedId), id: pk.id }, e.currentTarget)}
          title={pk?.id ? t(dm.abrirFicha, { name: pk.name }) : undefined}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-tile transition-colors enabled:hover:bg-raised"
        >
          <PokemonSprite looktype={pk?.looktype} species={pk?.speciesId} size={38} shiny={pk?.shiny} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-display text-base font-bold text-fg">{acc.nick}</span>
            {acc.vip && <span className="rounded-full bg-brand/10 px-1.5 py-0.5 text-[10px] font-semibold text-brand">VIP</span>}
          </div>
          <div className="tnum truncate text-xs text-mute">{t(dm.treinadorNv, { n: fmtShort(acc.level) })}</div>
          {acc.stale && <StaleChip at={acc.staleAt} className="mt-1" />}
          {connectPhase(acc) && (
            <div className="mt-1">
              <ConnectingPill label={connectPhase(acc)!} />
            </div>
          )}
          {(acc.location || acc.map) && (
            <div className="mt-1 flex min-w-0">
              <LocationChip location={acc.location} map={acc.map} />
            </div>
          )}
        </div>
      </div>

      {/* Barra de HP */}
      {pk && pk.maxHp > 0 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1 font-medium text-fg">
              <Heart className="size-3 fill-current" style={{ color: hpColor(hpPct) }} aria-hidden />
              {pk.name} {pk.shiny && <ShinyMark />}
              {pk.level != null && <span className="tnum text-mute">{t(dm.nv, { n: fmtShort(pk.level) })}</span>}
            </span>
            <span className="tnum text-mute">
              {fmtShort(pk.hp)}/{fmtShort(pk.maxHp)} ({Math.round(hpPct)}%)
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-tile">
            <div className="h-full rounded-full transition-all" style={{ width: `${hpPct}%`, background: hpColor(hpPct) }} />
          </div>
        </div>
      )}

      {/* Avisos de estado */}
      {acc.paused && (
        <div className="space-y-2 rounded-well bg-warning/10 p-2.5 text-xs text-warning">
          <p className="font-medium">
            {acc.farmPausePending ? t(dm.aguardandoFimPausar) : t(dm.pausadaDesconectada)}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={pause.busy}
              onClick={() => void pause.setPaused(false)}
              className="btn border-transparent bg-success/15 px-2.5 py-1 text-xs text-success hover:bg-success/25"
            >
              <Play className="size-3" aria-hidden />
              {t(dm.retomarConta)}
            </button>
            {acc.farmPausePending && (acc.escapeRopes ?? 0) > 0 && (
              <button
                type="button"
                disabled={pause.busy}
                onClick={() => void pause.setPaused(true, "rope")}
                className="btn px-2.5 py-1 text-xs"
              >
                Rope (×{acc.escapeRopes})
              </button>
            )}
          </div>
        </div>
      )}

      {ctrl.paused && (
        <div className="space-y-2 rounded-well bg-brand/10 p-2.5 text-xs text-brand">
          <p className="font-medium">{ctrl.reasonText ?? t(dm.autoDesativada)}</p>
          <button
            type="button"
            disabled={ctrl.busy === "automation"}
            onClick={() => void ctrl.toggleAutomation()}
            className="btn border-transparent bg-success/15 px-2.5 py-1 text-xs text-success hover:bg-success/25"
          >
            {ctrl.busy === "automation" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Play className="size-3" aria-hidden />}
            {acc.paused ? t(dm.retomarAtivar) : t(dm.ativarAutomacao)}
          </button>
        </div>
      )}

      {/* Ações rápidas */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={pause.busy}
          onClick={() => void pause.toggle()}
          className={`btn justify-center px-2 py-1.5 text-xs ${acc.paused ? "border-transparent bg-success/15 text-success" : ""}`}
        >
          {acc.paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
          {pause.pending ? t(dm.cancelar) : pause.label}
        </button>
        <button
          type="button"
          disabled={ctrl.busy === "automation"}
          onClick={() => void ctrl.toggleAutomation()}
          className={`btn justify-center px-2 py-1.5 text-xs ${
            ctrl.paused ? "border-transparent bg-brand/15 text-brand" : "border-transparent bg-success/15 text-success"
          }`}
        >
          <Hand className="size-3.5" aria-hidden />
          {ctrl.paused ? t(dm.ativarAuto) : t(dm.pausarAuto)}
        </button>
        <button
          type="button"
          disabled={ctrl.busy === "browser" || (!isBrowser && !ctrl.canUseBrowser)}
          onClick={() => void ctrl.switchMode(isBrowser ? "direct" : "browser")}
          className="btn justify-center px-2 py-1.5 text-xs"
        >
          {isBrowser ? <Globe className="size-3.5" aria-hidden /> : <Monitor className="size-3.5" aria-hidden />}
          {isBrowser ? t(dm.conexaoDireta) : t(dm.navegador)}
        </button>
        <button
          type="button"
          onClick={() => onOpenLive(selectedId)}
          className="btn justify-center px-2 py-1.5 text-xs"
        >
          <Sword className={`size-3.5 ${acc.status === "online" ? "text-danger" : ""}`} aria-hidden />
          {t(dm.batalha)}
        </button>
      </div>

      {isBrowser && desktop && deck && (
        <div className="grid grid-cols-4 gap-1">
          <button type="button" onClick={() => void deck.reload(selectedId)} className="btn justify-center px-1.5 py-1 text-xs" title={t(dm.recarregar)}>
            <RotateCw className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setDeckAccountMuted(selectedId, next);
              void deck.setMuted(selectedId, next);
            }}
            className="btn justify-center px-1.5 py-1 text-xs"
            data-active={!muted || undefined}
            title={muted ? t(dm.ativarSom) : t(dm.silenciar)}
          >
            {muted ? <VolumeX className="size-3.5" aria-hidden /> : <Volume2 className="size-3.5" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={() => void (detached ? deck.redock(selectedId) : deck.detach(selectedId))}
            className="btn justify-center px-1.5 py-1 text-xs"
            data-active={detached || undefined}
            title={detached ? t(dm.trazerVolta) : t(dm.destacarJanela)}
          >
            {detached ? <PictureInPicture2 className="size-3.5" aria-hidden /> : <ExternalLink className="size-3.5" aria-hidden />}
          </button>
          <button type="button" onClick={() => toggleFocusAccount(selectedId)} className="btn justify-center px-1.5 py-1 text-xs" title={t(dm.ampliarGrade)}>
            <Maximize2 className="size-3.5" aria-hidden />
          </button>
        </div>
      )}

      {/* Rendimento & saldo */}
      <div className="grid grid-cols-2 gap-1.5 border-t border-line pt-3">
        <div className="rounded-well bg-tile px-2.5 py-2">
          <div className="text-[11px] text-mute">{t(dm.xpPorHora)}</div>
          <div className="tnum text-sm font-bold text-success">+{fmtShort(acc.xpPerHour)}</div>
        </div>
        <div className="rounded-well bg-tile px-2.5 py-2">
          <div className="text-[11px] text-mute">{t(dm.ouroPorHora)}</div>
          <div className="tnum text-sm font-bold text-coin">+{fmtShort(acc.goldPerHour)}</div>
        </div>
        <div className="flex items-center gap-1.5 rounded-well bg-tile px-2.5 py-1.5 text-xs">
          <Coin kind="gold" size={14} />
          <span className="tnum font-semibold text-fg">{fmtShort(acc.gold)}</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-well bg-tile px-2.5 py-1.5 text-xs">
          <Coin kind="gem" size={14} />
          <span className="tnum font-semibold text-fg">{fmtShort(acc.gems)}</span>
        </div>
      </div>

      <BoostsBar boosts={acc.boosts} className="border-t border-line pt-3" />

      {/* Progresso de XP: quanto falta para o próximo nível do treinador e do Pokémon */}
      {(xpProgress(acc.xp) || xpProgress(pk?.xp)) && (
        <div className="space-y-2 border-t border-line pt-3">
          {[
            { key: "t", label: t(dm.treinadorNv, { n: fmtShort(acc.level) }), p: xpProgress(acc.xp), color: XP_TRAINER },
            { key: "m", label: pk ? `${pk.name} ${t(dm.nv, { n: fmtShort(pk.level ?? 0) })}` : "Pokémon", p: xpProgress(pk?.xp), color: XP_MON },
          ].map(
            (row) =>
              row.p && (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-fg">{row.label}</span>
                    <span className="tnum shrink-0 text-mute" title={t(dm.faltamTitle, { n: fmtShort(row.p.falta) })}>
                      {t(dm.faltam, { pct: Math.floor(row.p.pct * 100), n: fmtShort(row.p.falta) })}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-tile">
                    <div className="h-full rounded-full transition-all" style={{ width: `${row.p.pct * 100}%`, background: row.color }} />
                  </div>
                </div>
              ),
          )}
        </div>
      )}

      {/* Sessão: o mesmo que a aba Sessão do card de Contas */}
      {acc.session && (
        <div className="space-y-2 border-t border-line pt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-mute">{t(dm.sessao)}</span>
            <span className="tnum inline-flex items-center gap-1 font-semibold text-fg" title={t(dm.tempoSessao)}>
              <Clock className="size-3 text-mute" aria-hidden />
              <SessionClock startedAt={acc.session.startedAt} />
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {SESSION_ITEMS.map((it) => (
              <div key={it.key} className="flex items-center gap-1.5 rounded-well bg-tile px-2 py-1.5 text-xs" title={itemLabel(it.label)}>
                <ItemSprite icon={it.icon} size={18} alt={it.label} />
                <span className="min-w-0 flex-1 truncate text-mute">{shortItem(itemLabel(it.label))}</span>
                <span className="tnum font-semibold text-fg">{fmtShort(acc.session?.items[it.key] ?? 0)}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-mute">
            {acc.session.shinies && (
              <span className="tnum" title={t(dm.shiniesSessao)}>
                {t(dm.vistosCapt, { seen: acc.session.shinies.seen, caught: acc.session.shinies.captured })}
              </span>
            )}
            {acc.captured && (
              <span className="tnum" title={t(dm.capturadosConta)}>
                <b className="text-fg">{fmtShort(acc.captured.total)}</b> Pokémons{acc.captured.shiny ? ` · ${acc.captured.shiny} shiny` : ""}
              </span>
            )}
          </div>
        </div>
      )}

      <AccountResourceUsage accountId={selectedId} />

      {/* Itens equipados */}
      <div className="space-y-1.5 border-t border-line pt-3">
        <div className="text-xs font-semibold text-mute">{t(dm.itensEquipados)}</div>
        <div className="grid grid-cols-1 gap-1">
          {(
            [
              { kind: "potion" as const, label: t(dm.pocao), item: acc.equipped?.potion, ok: Boolean(options) },
              { kind: "ball" as const, label: t(dm.pokebola), item: acc.equipped?.ball, ok: Boolean(options) },
              { kind: "revive" as const, label: t(dm.revive), item: acc.equipped?.revive, ok: Boolean(options?.revive) },
            ]
          ).map(({ kind, label, item, ok }) => (
            <button
              key={kind}
              type="button"
              disabled={!ok}
              onClick={(e) => onOpenEquip(selectedId, kind, e.currentTarget.getBoundingClientRect())}
              className="flex items-center gap-2 rounded-well bg-tile px-2.5 py-1.5 text-left text-xs transition-colors enabled:hover:bg-raised disabled:opacity-50"
            >
              <ItemSprite icon={item?.icon} size={20} alt="" />
              <span className="min-w-0 flex-1 truncate font-medium text-fg">{item?.name ?? label}</span>
              <span className="tnum text-mute">{item ? `×${fmtShort(item.qty)}` : "—"}</span>
              {ok && <ChevronDown className="size-3.5 text-mute" aria-hidden />}
            </button>
          ))}
        </div>
      </div>

      {/* Equipe */}
      {acc.team && acc.team.length > 0 && (
        <div className="space-y-1.5 border-t border-line pt-3">
          <div className="text-xs font-semibold text-mute">{t(dm.equipe)}</div>
          <div className="space-y-1">
            {acc.team.map((m, idx) => {
              const mpct = m.maxHp > 0 ? Math.max(0, Math.min(100, (m.hp / m.maxHp) * 100)) : 0;
              return (
                <div key={m.id ?? idx} className={`flex items-center gap-2 rounded-well px-2 py-1 text-xs ${m.active ? "bg-brand/10" : "bg-tile"}`}>
                  <button
                    type="button"
                    disabled={!m.id}
                    onClick={(e) => m.id && openSheet({ kind: "own", account: accountNumber(selectedId), id: m.id }, e.currentTarget)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <PokemonSprite looktype={m.looktype} species={m.speciesId} size={22} shiny={m.shiny} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-fg">
                        {m.name} <span className="tnum text-mute">{t(dm.nvCurto, { n: fmtShort(m.level) })}</span>
                      </div>
                      <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-raised">
                        <div className="h-full rounded-full" style={{ width: `${mpct}%`, background: hpColor(mpct) }} />
                      </div>
                    </div>
                  </button>
                  {!m.active && m.id && acc.status === "online" && (
                    <button
                      type="button"
                      disabled={teamBusy === m.id}
                      onClick={() => {
                        setTeamBusy(m.id!);
                        void actions.setActivePokemon(selectedId, m.id!).finally(() => setTeamBusy(null));
                      }}
                      className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-mute hover:bg-raised hover:text-brand disabled:opacity-50"
                    >
                      {t(dm.ativar)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Hunt & automações */}
      <div className="space-y-2 border-t border-line pt-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-mute">{t(dm.huntAutomacao)}</span>
          <span className="tnum text-mute">{t(dm.ativas, { on: autoCount.on, total: autoCount.total })}</span>
        </div>
        <div className="rounded-well bg-tile px-2.5 py-2 text-xs">
          <div className="truncate font-medium text-fg">
            {huntModeLabel(acc.automation, acc.automation?.huntSlug === acc.hunt?.slug ? acc.huntName : null)}
          </div>
          {acc.huntName && huntModeOf(acc.automation) === "manual" && (
            <div className="mt-0.5 truncate text-mute">{t(dm.huntAtual, { name: acc.huntName })}</div>
          )}
          {acc.hunt && (!acc.location || acc.location.inHunt) && (
            <div className="tnum mt-0.5 truncate text-mute">
              {fmtDuration(acc.hunt.minutes)}
              {acc.hunt.kills > 0 && <> · {t(dm.abatesN, { n: fmtShort(acc.hunt.kills) })}</>}
              {acc.hunt.minutes >= 1 && <> · {t(dm.abatesH, { n: fmtShort(Math.round(acc.hunt.kills / (acc.hunt.minutes / 60))) })}</>}
            </div>
          )}
          {acc.huntPending && <div className="mt-0.5 truncate text-brand">{t(dm.proximaFila, { name: acc.huntPending.name })}</div>}
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            className="btn flex-1 justify-center px-2 py-1.5 text-xs"
            data-active="true"
            onClick={() => onOpenDetails(selectedId, "automacao")}
          >
            <Bot className="size-3.5" aria-hidden />
            {t(dm.configAutomacoes)}
          </button>
          <button
            type="button"
            className="btn px-2.5 py-1.5 text-xs"
            onClick={() => onOpenDetails(selectedId, "geral")}
          >
            {t(dm.detalhes)}
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Chip de conta do seletor do painel lateral. Componente próprio porque assina a telemetria da conta:
 *  chamar o hook dentro do ids.map() mudava a quantidade de hooks ao adicionar/remover conta e derrubava a tela. */
function AccountChip({ id, active, onSelect }: { id: string; active: boolean; onSelect: (id: string) => void }) {
  const acc = useAccount(id);
  const dot =
    acc?.status === "online" ? "bg-success" : acc?.status === "paused_cooldown" ? "bg-warning" : "bg-danger";
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      className={`inline-flex max-w-[115px] items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium transition-colors ${
        active ? "bg-brand text-void font-semibold" : "bg-tile text-mute hover:bg-raised hover:text-fg"
      }`}
    >
      <span className={`size-1.5 shrink-0 rounded-full ${dot}`} />
      <span className="truncate">{acc?.nick ?? id}</span>
    </button>
  );
}

/** Painel multi-contas embutido no navegador (até 4 contas do PokéIdle lado a lado). */
export function DeckView() {
  const t = useT();
  const isWide = useMinWidth(1024); // o painel lateral só aparece a partir de 1024px (lg)
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const state = useDeckState();
  const overlayHidden = useDeckOverlayHidden();
  const deck = window.tavern?.deck;

  const [views, setViews] = useState<DeckViewInfo[]>([]);
  const [detail, setDetail] = useState<{ accId: string; tab: DetailTab } | null>(null);
  const [liveId, setLiveId] = useState<string | null>(null);
  const [equipPicker, setEquipPicker] = useState<{ accId: string; kind: EquipKind; anchor: DOMRect; hideViews: boolean } | null>(null);

  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const roRef = useRef<ResizeObserver | null>(null);
  const rafRef = useRef(0);

  const equipPopoverOverlapsGame = (kind: EquipKind, accountId: string, anchor: DOMRect) => {
    const width = 288;
    const count = accounts[accountId]?.equipped?.options?.[kind]?.length ?? 0;
    const height = count * 52 + 78;
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
    const below = anchor.bottom + 6 + height <= window.innerHeight;
    const top = below ? anchor.bottom + 6 : Math.max(8, anchor.top - 6 - height);
    return Object.values(slotRefs.current).some((el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      return left < rect.right && left + width > rect.left && top < rect.bottom && top + height > rect.top;
    });
  };

  const viewsMap = useMemo(() => Object.fromEntries(views.map((v) => [v.accountId, v])), [views]);

  const effectiveFocusId = useMemo(() => {
    if (ids.length === 0) return null;
    return state.focusAccount && ids.includes(state.focusAccount) ? state.focusAccount : ids[0]!;
  }, [ids, state.focusAccount]);

  const selectedAccId = useMemo(() => {
    if (ids.length === 0) return null;
    if (state.layout === "focus" && effectiveFocusId) return effectiveFocusId;
    return state.selectedAccount && ids.includes(state.selectedAccount) ? state.selectedAccount : ids[0]!;
  }, [ids, state.layout, effectiveFocusId, state.selectedAccount]);

  const visibleIds = useMemo(() => {
    if (state.layout === "focus") return effectiveFocusId ? [effectiveFocusId] : [];
    return ids;
  }, [state.layout, effectiveFocusId, ids]);

  // Refs para syncNow nunca precisar recriar efeitos nem disparar deck.sync([]) a cada tick de telemetria
  const visibleIdsRef = useRef(visibleIds);
  visibleIdsRef.current = visibleIds;
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const viewsMapRef = useRef(viewsMap);
  viewsMapRef.current = viewsMap;
  const overlayHiddenRef = useRef(overlayHidden);
  overlayHiddenRef.current = overlayHidden;

  const syncNow = useCallback(() => {
    if (!deck) return;
    if (overlayHiddenRef.current || document.hidden) {
      deck.sync([]);
      return;
    }
    const slots: DeckSlotRect[] = [];
    for (const id of visibleIdsRef.current) {
      const acc = accountsRef.current[id];
      if (acc?.control?.mode !== "browser" || acc.paused || acc.blocked) continue;
      if (viewsMapRef.current[id]?.detached) continue;
      const el = slotRefs.current[id];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 20 && r.height >= 20) {
        slots.push({
          accountId: id,
          x: Math.round(r.left),
          y: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height),
        });
      }
    }
    deck.sync(slots);
  }, [deck]);

  const scheduleSync = useCallback(() => {
    if (!deck) return;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(syncNow);
  }, [deck, syncNow]);

  const setSlotRef = useCallback(
    (id: string) => (el: HTMLDivElement | null) => {
      const prev = slotRefs.current[id];
      if (prev === el) return;
      if (prev && roRef.current) roRef.current.unobserve(prev);
      slotRefs.current[id] = el;
      if (el && roRef.current) roRef.current.observe(el);
      scheduleSync();
    },
    [scheduleSync],
  );

  useEffect(() => {
    if (!deck) return;
    void deck.list().then(setViews).catch(() => {});
    return deck.onChange(setViews);
  }, [deck]);

  useEffect(() => {
    if (deck) void deck.setAllMuted(state.muted);
    // Inicializa o estado salvo de som no BrowserHost depois que o painel montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck]);

  useEffect(() => {
    if (!deck) return;
    for (const view of views) {
      const saved = state.accountMuted[view.accountId];
      if (saved !== undefined && saved !== view.muted) void deck.setMuted(view.accountId, saved);
    }
  }, [deck, state.accountMuted, views]);

  const effectiveZoom = state.layout === "focus" ? 1 : state.zoom;
  useEffect(() => {
    if (!deck) return;
    void deck.setZoom(null, effectiveZoom);
  }, [deck, effectiveZoom, views.length]);

  useEffect(() => {
    if (!deck || state.reloadSeq === 0) return;
    for (const id of ids) {
      if (accountsRef.current[id]?.control?.mode === "browser") void deck.reload(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.reloadSeq]);

  useEffect(() => {
    if (!deck) return;
    const ro = new ResizeObserver(scheduleSync);
    roRef.current = ro;
    for (const el of Object.values(slotRefs.current)) {
      if (el) ro.observe(el);
    }
    window.addEventListener("resize", scheduleSync);
    window.addEventListener("scroll", scheduleSync, true);
    document.addEventListener("visibilitychange", scheduleSync);
    scheduleSync();
    return () => {
      cancelAnimationFrame(rafRef.current);
      ro.disconnect();
      roRef.current = null;
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("scroll", scheduleSync, true);
      document.removeEventListener("visibilitychange", scheduleSync);
    };
  }, [deck, scheduleSync]);

  // Só limpa as WebContentsViews ao sair da aba Navegador (desmontagem do DeckView)
  useEffect(() => {
    return () => {
      deck?.sync([]);
    };
  }, [deck]);

  const modePauseSig = visibleIds
    .map((id) => {
      const a = accounts[id];
      return `${id}:${a?.control?.mode ?? ""}:${a?.paused ? 1 : 0}:${a?.farmPausePending ? 1 : 0}:${a?.blocked ? 1 : 0}`;
    })
    .join("|");

  useEffect(() => {
    scheduleSync();
  }, [overlayHidden, views, state.inspectorOpen, state.layout, modePauseSig, scheduleSync]);

  const gridClass = useMemo(() => {
    if (state.layout === "focus") return "grid-cols-1 grid-rows-1";
    if (state.layout === "rows") return "grid-cols-1 auto-rows-fr";
    if (state.layout === "cols") {
      if (ids.length <= 1) return "grid-cols-1";
      if (ids.length === 2) return "grid-cols-1 md:grid-cols-2";
      if (ids.length === 3) return "grid-cols-1 md:grid-cols-3";
      return "grid-cols-1 md:grid-cols-2 xl:grid-cols-4";
    }
    // grade 2x2
    if (ids.length <= 1) return "grid-cols-1";
    if (ids.length === 2) return "grid-cols-1 md:grid-cols-2";
    return "grid-cols-1 md:grid-cols-2 md:grid-rows-2";
  }, [state.layout, ids.length]);

  if (ids.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="card flex max-w-md flex-col items-center gap-3 p-8 text-center">
          <img src="/games/pokeidle.png" alt="" className="size-12 rounded-xl object-contain" aria-hidden />
          <h2 className="text-lg font-bold text-fg">{t(dm.nenhumaConta)}</h2>
          <p className="text-sm text-mute">
            {t(dm.adicioneAte)}
          </p>
          <button type="button" className="btn mt-1" data-active="true" onClick={openDeckAdd}>
            <Plus className="size-4" aria-hidden />
            {t(dm.adicionarConta)}
          </button>
        </div>
        <AnimatePresence>{state.addOpen && <AddAccountDialog onClose={closeDeckAdd} onDone={() => {}} />}</AnimatePresence>
      </div>
    );
  }

  const inspectorVisible = state.inspectorOpen && isWide;
  const equipAcc = equipPicker ? accounts[equipPicker.accId] : null;
  const equipOptions = equipAcc?.equipped?.options;

  return (
    <div className="flex min-h-0 flex-1 gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {state.layout === "focus" && (
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t(dm.contasFoco)}>
            {ids.map((id) => {
              const a = accounts[id];
              if (!a) return null;
              const on = id === effectiveFocusId;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setFocusedDeckAccount(id)}
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    on ? "bg-brand text-void font-semibold" : "bg-surface text-mute hover:bg-tile hover:text-fg"
                  }`}
                >
                  <span
                    className={`size-2 rounded-full ${
                      a.status === "online" ? (on ? "bg-void" : "bg-success") : a.status === "paused_cooldown" ? "bg-warning" : "bg-danger"
                    }`}
                  />
                  <span>{a.nick}</span>
                  <span className="opacity-75">{a.control?.mode === "browser" ? t(dm.navegador) : t(dm.direto)}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className={`grid min-h-0 flex-1 gap-2 ${gridClass}`}>
          {visibleIds.map((id) => {
            const isCompact = state.layout === "cols" && visibleIds.length >= 3;
            const isTight = isCompact || (state.inspectorOpen && state.layout === "grid" && visibleIds.length >= 3);
            return (
              <DeckPane
                key={id}
                accId={id}
                viewInfo={viewsMap[id]}
                overlayHidden={overlayHidden}
                focused={state.layout === "focus" && effectiveFocusId === id}
                selected={state.inspectorOpen && selectedAccId === id}
                compact={isCompact}
                tight={isTight}
                inspectorVisible={inspectorVisible}
                setSlotRef={setSlotRef(id)}
                onSelect={() => setSelectedDeckAccount(id)}
                onOpenDetails={(tab = "geral") => setDetail({ accId: id, tab })}
                onOpenLive={() => setLiveId(id)}
                onOpenEquip={(kind, anchor) => setEquipPicker({ accId: id, kind, anchor, hideViews: true })}
              />
            );
          })}
        </div>
      </div>

      {state.inspectorOpen && selectedAccId && accounts[selectedAccId] && (
        <DeckInspector
          ids={ids}
          selectedId={selectedAccId}
          viewsMap={viewsMap}
          onSelectAccount={(id) => {
            setSelectedDeckAccount(id);
            if (state.layout === "focus") setFocusedDeckAccount(id);
          }}
          onOpenDetails={(id, tab) => setDetail({ accId: id, tab })}
          onOpenLive={(id) => setLiveId(id)}
          onOpenEquip={(id, kind, anchor) => setEquipPicker({ accId: id, kind, anchor, hideViews: equipPopoverOverlapsGame(kind, id, anchor) })}
        />
      )}

      <AnimatePresence>
        {equipPicker && equipOptions && equipAcc && (
          <EquipPopover
            key={`${equipPicker.accId}:${equipPicker.kind}`}
            kind={equipPicker.kind}
            accId={equipPicker.accId}
            options={equipOptions[equipPicker.kind] ?? []}
            selectedId={(equipPicker.kind === "ball" ? equipAcc.equipped?.ball : equipPicker.kind === "revive" ? equipAcc.equipped?.revive : equipAcc.equipped?.potion)?.id}
            anchor={equipPicker.anchor}
            hideDeckViews={equipPicker.hideViews}
            onClose={() => setEquipPicker(null)}
          />
        )}
      </AnimatePresence>

      {detail && (
        <AccountDetailModal
          accId={detail.accId}
          open
          initialTab={detail.tab}
          onClose={() => setDetail(null)}
          onOpenLive={() => {
            setLiveId(detail.accId);
            setDetail(null);
          }}
        />
      )}
      {liveId && <LiveModal accId={liveId} open onClose={() => setLiveId(null)} />}
      <AnimatePresence>{state.addOpen && <AddAccountDialog onClose={closeDeckAdd} onDone={() => {}} />}</AnimatePresence>
    </div>
  );
}
