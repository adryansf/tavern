import { AnimatePresence } from "framer-motion";
import { Bell, Check, ChevronDown, Globe, Monitor, Pencil, Plus, Power, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChannelGuide } from "@/components/ChannelGuide";
import { OverflowMenu } from "@/components/OverflowMenu";
import { TelegramWizard } from "@/components/TelegramWizard";
import { Check2, Chip, Labeled, Modal, Notice, SettingRow, SettingsSection } from "@/components/SettingsView";
import { ConfirmDialog } from "@/components/ui";
import {
  AuthError,
  admin,
  type AdminAccount,
  type GlobalSettings,
  type ImportResult,
  type NotificationItem,
} from "@/lib/admin";
import { isDesktop } from "@/lib/transport";
import { goToTab } from "@/lib/nav";
import { openOnboarding } from "@/lib/onboarding";
import { locale, msgs, tr, useT, type StrMsg } from "@/lib/i18n";
import { TimeZonePicker, displayCity } from "@/components/TimeZonePicker";

/**
 * Queda por login externo (a conta foi aberta em outro lugar). O núcleo escreve o motivo no idioma do app, então
 * a checagem reconhece a frase nos três idiomas (além do código 4001).
 */
const EXTERNAL_LOGIN = /4001|login externo|external sign-in|inicio de sesión externo/i;
/** Mesma validação do backend (`games/pokeidle/src/api/admin-api.ts`). */
const DISCORD_WEBHOOK_RE = /^https:\/\/(?:canary\.|ptb\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+\/?$/;

const fmtWebhookHint = (hint: string) => (hint.startsWith("…") ? hint : `…${hint.replace(/…$/, "")}`);

const m = msgs({
  erroInesperado: { pt: "Erro inesperado", en: "Unexpected error", es: "Error inesperado" },
  desligada: { pt: "Desligada", en: "Off", es: "Apagada" },
  conectada: { pt: "Conectada", en: "Connected", es: "Conectada" },
  pausada: { pt: "Pausada", en: "Paused", es: "Pausada" },
  acaoNecessaria: { pt: "Ação necessária", en: "Action needed", es: "Acción necesaria" },
  conectando: { pt: "Conectando…", en: "Connecting…", es: "Conectando…" },
  offline: { pt: "Offline", en: "Offline", es: "Sin conexión" },
  salvo: { pt: "Salvo", en: "Saved", es: "Guardado" },
  modoConexao: { pt: "Modo de conexão", en: "Connection mode", es: "Modo de conexión" },
  soDesktop: { pt: "Disponível só no aplicativo de desktop", en: "Only available in the desktop app", es: "Disponible solo en la aplicación de escritorio" },
  navegador: { pt: "Navegador", en: "Browser", es: "Navegador" },
  conexaoDireta: { pt: "Conexão direta", en: "Direct connection", es: "Conexión directa" },
  modoExplica: {
    pt: (v: { canBrowser: boolean }) => (
      <>
        <b className="text-fg">Navegador:</b> o jogo roda embutido no painel da aba Navegador (padrão)
        {v.canBrowser ? "." : " (disponível só no aplicativo de desktop)."}{" "}
        <b className="text-fg">Conexão direta:</b> o Tavern fala direto com o servidor do jogo, sem abrir o navegador (mais leve).
      </>
    ),
    en: (v: { canBrowser: boolean }) => (
      <>
        <b className="text-fg">Browser:</b> the game runs embedded in the Browser tab dashboard (default)
        {v.canBrowser ? "." : " (only available in the desktop app)."}{" "}
        <b className="text-fg">Direct connection:</b> Tavern talks straight to the game server, without opening the browser (lighter).
      </>
    ),
    es: (v: { canBrowser: boolean }) => (
      <>
        <b className="text-fg">Navegador:</b> el juego se ejecuta integrado en el panel de la pestaña Navegador (predeterminado)
        {v.canBrowser ? "." : " (disponible solo en la aplicación de escritorio)."}{" "}
        <b className="text-fg">Conexión directa:</b> Tavern habla directamente con el servidor del juego, sin abrir el navegador (más ligero).
      </>
    ),
  },
  pausarAoMexer: { pt: "Pausar automação quando eu mexer no jogo", en: "Pause automation when I use the game", es: "Pausar la automatización cuando use el juego" },
  retomarApos: { pt: "Retomar sozinha após N minutos sem mexer", en: "Resume on its own after N idle minutes", es: "Reanudar sola tras N minutos sin uso" },
  retomarHint: { pt: "0 = nunca retomar sozinha (só pelo botão).", en: "0 = never resume on its own (button only).", es: "0 = nunca reanudar sola (solo con el botón)." },
  testeFalhou: { pt: "O teste de conexão falhou.", en: "The connection test failed.", es: "La prueba de conexión falló." },
  contaAdicionada: { pt: "Conta adicionada", en: "Account added", es: "Cuenta añadida" },
  salvaNoModo: {
    pt: (v: { nick: string; nivel: string }) => (
      <>
        <b>{v.nick}</b> foi salva no modo <b>Navegador</b> com a <b>automação desativada por segurança</b>
        {v.nivel ? ` (nível ${v.nivel})` : ""}.
      </>
    ),
    en: (v: { nick: string; nivel: string }) => (
      <>
        <b>{v.nick}</b> was saved in <b>Browser</b> mode with <b>automation turned off for safety</b>
        {v.nivel ? ` (level ${v.nivel})` : ""}.
      </>
    ),
    es: (v: { nick: string; nivel: string }) => (
      <>
        <b>{v.nick}</b> se guardó en modo <b>Navegador</b> con la <b>automatización desactivada por seguridad</b>
        {v.nivel ? ` (nivel ${v.nivel})` : ""}.
      </>
    ),
  },
  reviseAntes: {
    pt: (
      <>
        Revise poções, bolas e regras em <b className="text-fg">Detalhes → Automação</b> antes de ativar o bot, acompanhe na aba <b className="text-fg">Navegador</b> ou troque para <b className="text-fg">Conexão direta</b> quando quiser.
      </>
    ),
    en: (
      <>
        Review potions, balls and rules in <b className="text-fg">Details → Automation</b> before turning on the bot, follow along in the <b className="text-fg">Browser</b> tab, or switch to <b className="text-fg">Direct connection</b> whenever you want.
      </>
    ),
    es: (
      <>
        Revisa pociones, balls y reglas en <b className="text-fg">Detalles → Automatización</b> antes de activar el bot, síguelo en la pestaña <b className="text-fg">Navegador</b> o cambia a <b className="text-fg">Conexión directa</b> cuando quieras.
      </>
    ),
  },
  naoCliqueSair: {
    pt: (
      <>
        Não clique em <b>Sair</b> dentro do jogo. Se o jogo estiver aberto em outro navegador, feche essa aba: usar a mesma conta em outro lugar derruba a sessão (login externo).
      </>
    ),
    en: (
      <>
        Don't click <b>Log out</b> inside the game. If the game is open in another browser, close that tab: using the same account elsewhere drops the session (external login).
      </>
    ),
    es: (
      <>
        No hagas clic en <b>Salir</b> dentro del juego. Si el juego está abierto en otro navegador, cierra esa pestaña: usar la misma cuenta en otro lugar tumba la sesión (inicio de sesión externo).
      </>
    ),
  },
  abrirPasso: { pt: "Abrir passo a passo", en: "Open step by step", es: "Abrir paso a paso" },
  irNavegador: { pt: "Ir para Navegador", en: "Go to Browser", es: "Ir a Navegador" },
  concluir: { pt: "Concluir", en: "Done", es: "Finalizar" },
  adicionarConta: { pt: "Adicionar conta", en: "Add account", es: "Añadir cuenta" },
  entrePrimeiro: { pt: "Entre na janela do jogo primeiro", en: "Sign in in the game window first", es: "Inicia sesión en la ventana del juego primero" },
  semAlteracoes: { pt: "Nenhuma alteração para salvar", en: "No changes to save", es: "Sin cambios para guardar" },
  fecheOJogo: {
    pt: "Feche o jogo em outros navegadores antes de conectar a conta aqui. Duas conexões da mesma conta se derrubam (login externo).",
    en: "Close the game in other browsers before connecting the account here. Two connections to the same account knock each other out (external login).",
    es: "Cierra el juego en otros navegadores antes de conectar la cuenta aquí. Dos conexiones de la misma cuenta se tumban entre sí (inicio de sesión externo).",
  },
  loginExplica: {
    pt: (
      <>
        O login é feito pelo navegador embutido no aplicativo. A conta entra no modo <b className="text-fg">Navegador</b> com a <b className="text-fg">automação desativada</b> até você configurar e ativar — depois, você pode alternar para <b className="text-fg">Conexão direta</b> quando quiser.
      </>
    ),
    en: (
      <>
        You sign in through the browser built into the app. The account starts in <b className="text-fg">Browser</b> mode with <b className="text-fg">automation turned off</b> until you set it up and turn it on — later, you can switch to <b className="text-fg">Direct connection</b> whenever you want.
      </>
    ),
    es: (
      <>
        El inicio de sesión se hace en el navegador integrado en la aplicación. La cuenta entra en modo <b className="text-fg">Navegador</b> con la <b className="text-fg">automatización desactivada</b> hasta que la configures y la actives; después, puedes cambiar a <b className="text-fg">Conexión directa</b> cuando quieras.
      </>
    ),
  },
  janelaSoDesktop: {
    pt: "A janela de login pelo navegador só está disponível no aplicativo de desktop.",
    en: "The browser sign-in window is only available in the desktop app.",
    es: "La ventana de inicio de sesión en el navegador solo está disponible en la aplicación de escritorio.",
  },
  autenticada: {
    pt: (v: { nick: string }) => (
      <>
        Conta <b>{v.nick}</b> autenticada. Clique em <b>Salvar conta</b> para concluir.
      </>
    ),
    en: (v: { nick: string }) => (
      <>
        Account <b>{v.nick}</b> signed in. Click <b>Save account</b> to finish.
      </>
    ),
    es: (v: { nick: string }) => (
      <>
        Cuenta <b>{v.nick}</b> autenticada. Haz clic en <b>Guardar cuenta</b> para terminar.
      </>
    ),
  },
  aguardandoLogin: { pt: "Aguardando o login na janela…", en: "Waiting for sign-in in the window…", es: "Esperando el inicio de sesión en la ventana…" },
  entrarOutra: { pt: "Entrar com outra conta", en: "Sign in with another account", es: "Iniciar sesión con otra cuenta" },
  abrirParaEntrar: { pt: "Abrir o jogo para entrar", en: "Open the game to sign in", es: "Abrir el juego para iniciar sesión" },
  salvarMesmoAssim: { pt: "Salvar mesmo assim", en: "Save anyway", es: "Guardar de todos modos" },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  salvando: { pt: "Salvando…", en: "Saving…", es: "Guardando…" },
  salvarConta: { pt: "Salvar conta", en: "Save account", es: "Guardar cuenta" },
  editarNick: { pt: "Editar {nick}", en: "Edit {nick}", es: "Editar {nick}" },
  automacoesFicam: {
    pt: (
      <>
        As automações (captura, cura, reposição na loja, Auto-Centro, modo de hunt…) ficam no <b className="text-fg">card da conta → Detalhes → Automação</b> e valem na hora, sem reiniciar.
      </>
    ),
    en: (
      <>
        Automations (catching, healing, shop restocking, Auto-Center, hunt mode…) live in the <b className="text-fg">account card → Details → Automation</b> and apply instantly, no restart needed.
      </>
    ),
    es: (
      <>
        Las automatizaciones (captura, curación, reposición en la tienda, Auto-Centro, modo de hunt…) están en la <b className="text-fg">tarjeta de la cuenta → Detalles → Automatización</b> y se aplican al instante, sin reiniciar.
      </>
    ),
  },
  refazerLogin: { pt: "Refazer login pelo navegador", en: "Sign in again through the browser", es: "Volver a iniciar sesión en el navegador" },
  refazerQuando: {
    pt: "Use quando o jogo deixar de aceitar o login desta conta (sessão vencida ou encerrada).",
    en: "Use this when the game stops accepting this account's sign-in (session expired or ended).",
    es: "Úsalo cuando el juego deje de aceptar el inicio de sesión de esta cuenta (sesión vencida o cerrada).",
  },
  novoLogin: {
    pt: (v: { nick: string }) => (
      <>
        Novo login lido para <b>{v.nick}</b>. Clique em salvar para atualizar a conta.
      </>
    ),
    en: (v: { nick: string }) => (
      <>
        New sign-in read for <b>{v.nick}</b>. Click save to update the account.
      </>
    ),
    es: (v: { nick: string }) => (
      <>
        Nuevo inicio de sesión leído para <b>{v.nick}</b>. Haz clic en guardar para actualizar la cuenta.
      </>
    ),
  },
  entrarNovamente: { pt: "Entrar novamente", en: "Sign in again", es: "Iniciar sesión de nuevo" },
  abrirEntrarDeNovo: { pt: "Abrir o jogo para entrar de novo", en: "Open the game to sign in again", es: "Abrir el juego para iniciar sesión de nuevo" },
  apenasDesktop: { pt: "Disponível apenas no aplicativo de desktop.", en: "Only available in the desktop app.", es: "Disponible solo en la aplicación de escritorio." },
  salvarReiniciar: { pt: "Salvar e reiniciar a conta", en: "Save and restart the account", es: "Guardar y reiniciar la cuenta" },
  desligar: { pt: "Desligar", en: "Turn off", es: "Apagar" },
  ligar: { pt: "Ligar", en: "Turn on", es: "Encender" },
  desligarNick: { pt: "Desligar {nick}", en: "Turn off {nick}", es: "Apagar {nick}" },
  ligarNick: { pt: "Ligar {nick}", en: "Turn on {nick}", es: "Encender {nick}" },
  reiniciarNick: { pt: "Reiniciar {nick}", en: "Restart {nick}", es: "Reiniciar {nick}" },
  editarNickBtn: { pt: "Editar {nick}", en: "Edit {nick}", es: "Editar {nick}" },
  acoesNick: { pt: "Ações para {nick}", en: "Actions for {nick}", es: "Acciones para {nick}" },
  desligarNickQ: { pt: "Desligar {nick}?", en: "Turn off {nick}?", es: "¿Apagar {nick}?" },
  desligarMsg: {
    pt: "Desligar desconecta a conta e não reconecta até você ligar de novo. Se quiser só parar o farm temporariamente, use Pausar (a conta fica no Centro Pokémon).",
    en: "Turning off disconnects the account and won't reconnect until you turn it back on. To pause farming temporarily instead, use Pause (the account stays at the Pokémon Center).",
    es: "Apagar desconecta la cuenta y no vuelve a conectarse hasta que la enciendas de nuevo. Si solo quieres pausar el farm temporalmente, usa Pausar (la cuenta queda en el Centro Pokémon).",
  },
  contaDesligadaOk: { pt: "Conta desligada.", en: "Account turned off.", es: "Cuenta apagada." },
  contaLigadaOk: { pt: "Conta ligada.", en: "Account turned on.", es: "Cuenta encendida." },
  contaReiniciadaOk: { pt: "Conexão reiniciada.", en: "Connection restarted.", es: "Conexión reiniciada." },
  reiniciarConexao: { pt: "Reiniciar a conexão", en: "Restart the connection", es: "Reiniciar la conexión" },
  reiniciar: { pt: "Reiniciar", en: "Restart", es: "Reiniciar" },
  editar: { pt: "Editar", en: "Edit", es: "Editar" },
  removerNick: { pt: "Remover {nick}", en: "Remove {nick}", es: "Eliminar {nick}" },
  sessaoNaoAceita: {
    pt: (
      <>
        O jogo não aceitou a sessão desta conta (venceu ou foi encerrada). Clique em <b>Editar</b> e faça login novamente pelo navegador.
      </>
    ),
    en: (
      <>
        The game didn't accept this account's session (it expired or was ended). Click <b>Edit</b> and sign in again through the browser.
      </>
    ),
    es: (
      <>
        El juego no aceptó la sesión de esta cuenta (venció o se cerró). Haz clic en <b>Editar</b> y vuelve a iniciar sesión en el navegador.
      </>
    ),
  },
  outroLogin: {
    pt: "Outro login tomou esta conta (provavelmente o jogo aberto no navegador). Feche-o: o bot tenta de novo sozinho a cada 5 minutos.",
    en: "Another sign-in took over this account (probably the game open in a browser). Close it: the bot retries on its own every 5 minutes.",
    es: "Otro inicio de sesión tomó esta cuenta (probablemente el juego abierto en el navegador). Ciérralo: el bot vuelve a intentarlo solo cada 5 minutos.",
  },
  removerNickQ: { pt: "Remover {nick}?", en: "Remove {nick}?", es: "¿Eliminar {nick}?" },
  removerMsg: {
    pt: "A conta deixa de ser gerenciada aqui e a sessão salva é apagada. Para voltar, será preciso entrar novamente pelo navegador. Nada muda no jogo.",
    en: "The account stops being managed here and the saved session is deleted. To bring it back, you'll need to sign in again through the browser. Nothing changes in the game.",
    es: "La cuenta deja de gestionarse aquí y se borra la sesión guardada. Para volver, tendrás que iniciar sesión de nuevo en el navegador. Nada cambia en el juego.",
  },
  remover: { pt: "Remover", en: "Remove", es: "Eliminar" },
  agora: { pt: "{clock} (agora)", en: "{clock} (now)", es: "{clock} (ahora)" },
  haMin: { pt: "{clock} (há {n}min)", en: "{clock} ({n}min ago)", es: "{clock} (hace {n}min)" },
  haH: { pt: "{clock} (há {n}h)", en: "{clock} ({n}h ago)", es: "{clock} (hace {n}h)" },
  alertasDesc: {
    pt: "Alertas de erros de compra, shinies, auto-centro, quedas e mercado (também enviados ao Telegram/Discord quando ativos).",
    en: "Alerts for purchase errors, shinies, auto-center, disconnects and market (also sent to Telegram/Discord when active).",
    es: "Alertas de errores de compra, shinies, auto-centro, caídas y mercado (también se envían a Telegram/Discord cuando están activos).",
  },
  marcarLidas: { pt: "Marcar lidas ({n})", en: "Mark as read ({n})", es: "Marcar como leídas ({n})" },
  limpar: { pt: "Limpar", en: "Clear", es: "Limpiar" },
  carregandoAlertas: { pt: "Carregando alertas…", en: "Loading alerts…", es: "Cargando alertas…" },
  nenhumAlerta: { pt: "Nenhum alerta registrado ainda.", en: "No alerts yet.", es: "Aún no hay alertas registradas." },
  nenhumAlertaHint: {
    pt: "Erros ao comprar na loja ou no mercado, shinies e quedas aparecerão aqui.",
    en: "Shop or market purchase errors, shinies and disconnects will show up here.",
    es: "Los errores al comprar en la tienda o en el mercado, los shinies y las caídas aparecerán aquí.",
  },
  centralNotif: { pt: "Central de notificações", en: "Notification center", es: "Centro de notificaciones" },
  centralAlertas: { pt: "Central de alertas", en: "Alert center", es: "Centro de alertas" },
  canais: { pt: "Canais (Discord / Telegram)", en: "Channels (Discord / Telegram)", es: "Canales (Discord / Telegram)" },
  carregando: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  tentarDeNovo: { pt: "Tentar de novo", en: "Try again", es: "Intentar de nuevo" },
  notifDiscordTelegram: { pt: "Notificações no Discord e no Telegram", en: "Discord and Telegram notifications", es: "Notificaciones en Discord y Telegram" },
  notifHint: {
    pt: "Canais, avisos do Mercado e relatório diário ficam na Central de notificações.",
    en: "Channels, Market alerts and the daily report are in the Notification center.",
    es: "Los canales, los avisos del Mercado y el informe diario están en el Centro de notificaciones.",
  },
  ativo: { pt: "Ativo", en: "Active", es: "Activo" },
  desligado: { pt: "Desligado", en: "Off", es: "Apagado" },
  pausado: { pt: "Pausado", en: "Paused", es: "Pausado" },
  abrirCanais: { pt: "Abrir canais", en: "Open channels", es: "Abrir canales" },
  reconectarDepois: { pt: "Reconectar depois de abrir a conta em outro lugar", en: "Reconnect after the account is opened elsewhere", es: "Reconectar después de abrir la cuenta en otro lugar" },
  reconectarHint: {
    pt: "Quando você entra numa conta pelo jogo ou outro aparelho, o bot espera esse tempo antes de tentar de novo, para não derrubar você. De 1 a 1440 minutos.",
    en: "When you sign in to an account through the game or another device, the bot waits this long before trying again, so it doesn't kick you out. From 1 to 1440 minutes.",
    es: "Cuando entras a una cuenta desde el juego u otro dispositivo, el bot espera este tiempo antes de volver a intentarlo, para no echarte. De 1 a 1440 minutos.",
  },
  minutosEspera: { pt: "Minutos de espera", en: "Wait minutes", es: "Minutos de espera" },
  minutos: { pt: "minutos", en: "minutes", es: "minutos" },
  esperaInvalida: { pt: "Informe um número inteiro de 1 a 1440.", en: "Enter a whole number from 1 to 1440.", es: "Indica un número entero de 1 a 1440." },
  salvar: { pt: "Salvar", en: "Save", es: "Guardar" },
  avancado: { pt: "Avançado", en: "Advanced", es: "Avanzado" },
  avancadoHint: {
    pt: "Endereço do servidor do jogo.",
    en: "Game server address.",
    es: "Dirección del servidor del juego.",
  },
  fuso: { pt: "Fuso horário", en: "Time zone", es: "Zona horaria" },
  fusoHint: {
    pt: "Define quando vira o dia do relatório diário e do limite diário das regras do mercado. As regras do jogo (passe, PVP) seguem sempre o horário de Brasília.",
    en: "Sets when the day turns for the daily report and the market rules' daily limit. Game rules (pass, PVP) always follow Brasília time.",
    es: "Define cuándo cambia el día del informe diario y del límite diario de las reglas del mercado. Las reglas del juego (pase, PVP) siguen siempre la hora de Brasilia.",
  },
  servidorJogo: { pt: "Servidor do jogo (WebSocket)", en: "Game server (WebSocket)", es: "Servidor del juego (WebSocket)" },
  servidorHint: { pt: "Padrão: {url}. Mudar reinicia as contas.", en: "Default: {url}. Changing it restarts the accounts.", es: "Predeterminado: {url}. Cambiarlo reinicia las cuentas." },
  servidorInvalido: {
    pt: "O endereço precisa começar com wss:// ou ws://.",
    en: "The address must start with wss:// or ws://.",
    es: "La dirección debe empezar con wss:// o ws://.",
  },
  confirmarServidorQ: { pt: "Alterar servidor do jogo?", en: "Change game server?", es: "¿Cambiar servidor del juego?" },
  confirmarServidorMsg: {
    pt: (v: { url: string }) => <>Alterar o servidor para <b className="break-all text-fg">{v.url}</b> reinicia a conexão de todas as contas conectadas.</>,
    en: (v: { url: string }) => <>Changing the server to <b className="break-all text-fg">{v.url}</b> restarts the connection for all connected accounts.</>,
    es: (v: { url: string }) => <>Cambiar el servidor a <b className="break-all text-fg">{v.url}</b> reinicia la conexión de todas las cuentas conectadas.</>,
  },
  salvarReiniciarContas: { pt: "Salvar e reiniciar", en: "Save and restart", es: "Guardar y reiniciar" },
  descartar: { pt: "Descartar", en: "Discard", es: "Descartar" },
  discordAtivado: { pt: "Discord ativado.", en: "Discord turned on.", es: "Discord activado." },
  discordPausado: { pt: "Discord pausado.", en: "Discord paused.", es: "Discord pausado." },
  receberDiscord: { pt: "Receber no Discord", en: "Receive on Discord", es: "Recibir en Discord" },
  webhookUrlLabel: { pt: "URL do webhook do Discord", en: "Discord webhook URL", es: "URL del webhook de Discord" },
  webhookInvalido: {
    pt: "Cole uma URL de webhook do Discord (https://discord.com/api/webhooks/ID/token).",
    en: "Paste a Discord webhook URL (https://discord.com/api/webhooks/ID/token).",
    es: "Pega una URL de webhook de Discord (https://discord.com/api/webhooks/ID/token).",
  },
  trocarWebhook: { pt: "Trocar webhook", en: "Change webhook", es: "Cambiar webhook" },
  configurarDiscord: { pt: "Configurar Discord", en: "Set up Discord", es: "Configurar Discord" },
  testeDiscord: { pt: "Mensagem de teste enviada ao Discord.", en: "Test message sent to Discord.", es: "Mensaje de prueba enviado a Discord." },
  enviarTeste: { pt: "Enviar teste", en: "Send test", es: "Enviar prueba" },
  webhookSalvoTeste: {
    pt: "Webhook salvo e mensagem de teste enviada ao Discord.",
    en: "Webhook saved and test message sent to Discord.",
    es: "Webhook guardado y mensaje de prueba enviado a Discord.",
  },
  webhookSalvoTesteFalhou: {
    pt: "Webhook salvo, mas a mensagem de teste falhou: {e}",
    en: "Webhook saved, but the test message failed: {e}",
    es: "Webhook guardado, pero el mensaje de prueba falló: {e}",
  },
  telegramAtivado: { pt: "Telegram ativado.", en: "Telegram turned on.", es: "Telegram activado." },
  telegramPausado: { pt: "Telegram pausado.", en: "Telegram paused.", es: "Telegram pausado." },
  receberTelegram: { pt: "Receber no Telegram", en: "Receive on Telegram", es: "Recibir en Telegram" },
  assistente3: {
    pt: "Um assistente guia você em 3 passos: criar o bot, mandar um “oi” para ele e confirmar a conversa. Leva cerca de 2 minutos.",
    en: "A wizard walks you through 3 steps: create the bot, send it a “hi” and confirm the chat. It takes about 2 minutes.",
    es: "Un asistente te guía en 3 pasos: crear el bot, enviarle un “hola” y confirmar la conversación. Toma unos 2 minutos.",
  },
  trocarConversaTitle: {
    pt: "Mandar os avisos para outra conversa ou grupo, com o mesmo bot",
    en: "Send alerts to another chat or group, with the same bot",
    es: "Enviar los avisos a otra conversación o grupo, con el mismo bot",
  },
  trocarConversa: { pt: "Trocar conversa", en: "Change chat", es: "Cambiar conversación" },
  trocarBot: { pt: "Trocar bot", en: "Change bot", es: "Cambiar bot" },
  testeTelegram: { pt: "Mensagem de teste enviada ao Telegram.", en: "Test message sent to Telegram.", es: "Mensaje de prueba enviado a Telegram." },
  configurarTelegram: { pt: "Configurar Telegram", en: "Set up Telegram", es: "Configurar Telegram" },
  usarAmbos: {
    pt: "Você pode usar o Discord, o Telegram ou os dois ao mesmo tempo. Tudo fica salvo neste computador.",
    en: "You can use Discord, Telegram or both at the same time. Everything is saved on this computer.",
    es: "Puedes usar Discord, Telegram o los dos al mismo tiempo. Todo se guarda en este equipo.",
  },
  avisosMercado: { pt: "Avisos do Mercado", en: "Market alerts", es: "Avisos del Mercado" },
  precisaCanal: { pt: "Precisa de Discord ou Telegram", en: "Needs Discord or Telegram", es: "Requiere Discord o Telegram" },
  vendaLigado: { pt: "Aviso de venda ligado.", en: "Sale alert on.", es: "Aviso de venta activado." },
  vendaDesligado: { pt: "Aviso de venda desligado.", en: "Sale alert off.", es: "Aviso de venta desactivado." },
  avisarVendido: {
    pt: "Avisar quando um anúncio das minhas contas for vendido",
    en: "Alert me when a listing from my accounts sells",
    es: "Avisarme cuando se venda un anuncio de mis cuentas",
  },
  precoLigado: { pt: "Aviso de preço alto ligado.", en: "High price alert on.", es: "Aviso de precio alto activado." },
  precoDesligado: { pt: "Aviso de preço alto desligado.", en: "High price alert off.", es: "Aviso de precio alto desactivado." },
  avisarCaro: {
    pt: "Avisar quando um item raro que eu tenho estiver caro em Gemas",
    en: "Alert me when a rare item I own is pricey in gems",
    es: "Avisarme cuando un objeto raro que tengo esté caro en gemas",
  },
  caroPeloMenos: { pt: "Caro = pelo menos", en: "Pricey = at least", es: "Caro = al menos" },
  limiteSalvo: { pt: "Limite salvo.", en: "Threshold saved.", es: "Límite guardado." },
  acimaMedia: { pt: "{p}% acima da média", en: "{p}% above average", es: "{p}% sobre el promedio" },
  precoComparado: {
    pt: "O preço alto é comparado com a média de 7 dias do Mercado. Cada item só é avisado de novo depois de 6 horas, ou se o preço subir ainda mais.",
    en: "The high price is compared with the Market's 7-day average. Each item is only alerted again after 6 hours, or if the price goes up even more.",
    es: "El precio alto se compara con el promedio de 7 días del Mercado. Cada objeto solo se vuelve a avisar después de 6 horas, o si el precio sube aún más.",
  },
  relatorioDiario: { pt: "Relatório diário", en: "Daily report", es: "Informe diario" },
  horarioRelatorio: { pt: "Horário do relatório", en: "Report time", es: "Hora del informe" },
  relatorioTzHint: {
    pt: "Usa o fuso horário configurado em Contas e jogo ({tz}).",
    en: "Uses the time zone set in Accounts & game ({tz}).",
    es: "Usa la zona horaria configurada en Cuentas y juego ({tz}).",
  },
  oQueEnvia: { pt: "O que é enviado nos canais ativos", en: "What gets sent to active channels", es: "Qué se envía a los canales activos" },
  evShiny: { pt: "Shiny encontrado ou capturado", en: "Shiny seen or caught", es: "Shiny encontrado o capturado" },
  evCapturas: { pt: "Capturas (Telegram)", en: "Catches (Telegram)", es: "Capturas (Telegram)" },
  evQuedas: { pt: "Queda ou volta da conta e erros", en: "Account disconnect/reconnect and errors", es: "Caída o regreso de la cuenta y errores" },
  evRaros: { pt: "Itens raros obtidos", en: "Rare items obtained", es: "Objetos raros obtenidos" },
  evMercado: { pt: "Avisos do Mercado (quando ativos abaixo)", en: "Market alerts (when enabled below)", es: "Avisos del Mercado (cuando están activos abajo)" },
  evRelatorio: { pt: "Relatório diário", en: "Daily report", es: "Informe diario" },
  removerTelegramQ: { pt: "Remover o Telegram?", en: "Remove Telegram?", es: "¿Eliminar Telegram?" },
  removerWebhookQ: { pt: "Remover o webhook do Discord?", en: "Remove the Discord webhook?", es: "¿Eliminar el webhook de Discord?" },
  removerTelegramMsg: {
    pt: "O bot deixa de enviar avisos ao Telegram. Para voltar, será preciso informar o Token e o Chat ID novamente.",
    en: "The bot stops sending alerts to Telegram. To bring it back, you'll need to enter the Token and Chat ID again.",
    es: "El bot deja de enviar avisos a Telegram. Para volver, tendrás que indicar el Token y el Chat ID de nuevo.",
  },
  removerWebhookMsg: {
    pt: "O bot deixa de enviar avisos ao Discord. Para voltar, será preciso colar a URL do webhook de novo.",
    en: "The bot stops sending alerts to Discord. To bring it back, you'll need to paste the webhook URL again.",
    es: "El bot deja de enviar avisos a Discord. Para volver, tendrás que pegar la URL del webhook de nuevo.",
  },
  telegramRemovido: { pt: "Telegram removido.", en: "Telegram removed.", es: "Telegram eliminado." },
  webhookRemovido: { pt: "Webhook removido.", en: "Webhook removed.", es: "Webhook eliminado." },
  contas: { pt: "Contas", en: "Accounts", es: "Cuentas" },
  deMax: { pt: " de {max}", en: " of {max}", es: " de {max}" },
  contasDesc: {
    pt: "Contas do PokéIdle conectadas neste computador (máximo de 4).",
    en: "PokéIdle accounts connected on this computer (up to 4).",
    es: "Cuentas de PokéIdle conectadas en este equipo (máximo 4).",
  },
  limiteCurto: {
    pt: "Limite de {max} contas",
    en: "Limit of {max} accounts",
    es: "Límite de {max} cuentas",
  },
  limiteContas: {
    pt: "Limite de {max} contas atingido. Remova uma para adicionar outra.",
    en: "Limit of {max} accounts reached. Remove one to add another.",
    es: "Se alcanzó el límite de {max} cuentas. Elimina una para añadir otra.",
  },
  nenhumaConta: {
    pt: (
      <>
        Nenhuma conta ainda. Clique em <b className="font-semibold text-fg">Adicionar conta</b> para começar.
      </>
    ),
    en: (
      <>
        No accounts yet. Click <b className="font-semibold text-fg">Add account</b> to get started.
      </>
    ),
    es: (
      <>
        Aún no hay cuentas. Haz clic en <b className="font-semibold text-fg">Añadir cuenta</b> para empezar.
      </>
    ),
  },
  conexaoNotif: { pt: "Conexão e notificações", en: "Connection and notifications", es: "Conexión y notificaciones" },
  conexaoNotifDesc: {
    pt: "Notificações do jogo, reconexão e opções avançadas.",
    en: "Game notifications, reconnection and advanced options.",
    es: "Notificaciones del juego, reconexión y opciones avanzadas.",
  },
});

const errMsg = (e: unknown) => (e instanceof Error ? e.message : tr(m.erroInesperado));

// ------------------------------------------------------------------ utilidades
type RowStatus = "online" | "paused" | "connecting" | "disabled" | "blocked" | "offline";

const ROW_STATUS_MAP: Record<RowStatus, { label: StrMsg; box: string; dot: string; pulse: boolean }> = {
  online: { label: m.conectada, box: "bg-success/10 text-success", dot: "bg-success", pulse: true },
  paused: { label: m.pausada, box: "bg-warning/10 text-warning", dot: "bg-warning", pulse: false },
  connecting: { label: m.conectando, box: "bg-raised text-mute", dot: "bg-mute", pulse: true },
  disabled: { label: m.desligada, box: "bg-raised text-mute", dot: "bg-mute/70", pulse: false },
  blocked: { label: m.acaoNecessaria, box: "bg-danger/10 text-danger", dot: "bg-danger", pulse: true },
  offline: { label: m.offline, box: "bg-danger/10 text-danger", dot: "bg-danger", pulse: false },
};

function AccountStatusPill({ status }: { status: RowStatus }) {
  const t = useT();
  const s = ROW_STATUS_MAP[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold transition-colors ${s.box}`}>
      <span className={`size-2 rounded-full ${s.dot} ${s.pulse ? "animate-pulseDot" : ""}`} aria-hidden />
      {t(s.label)}
    </span>
  );
}

function statusOf(a: AdminAccount): { status: RowStatus; detail: string | null } {
  if (!a.enabled) return { status: "disabled", detail: null };
  if (a.blocked) return { status: "blocked", detail: a.blocked.detail || null };
  switch (a.state) {
    case "ONLINE":
      return { status: "online", detail: null };
    case "PAUSED_COOLDOWN":
    case "PAUSED_MANUAL":
      return { status: "paused", detail: a.lastReason || null };
    case "CONNECTING":
    case "AUTHENTICATING":
    case "STARTING":
      return { status: "connecting", detail: null };
    default:
      return { status: "offline", detail: a.lastReason || null };
  }
}

function SavedBadge({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-1 text-xs font-medium text-success">
      <Check className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

// ------------------------------------------------------------------ modo de conexão (pós-login)
interface ConnForm {
  mode: "direct" | "browser";
  autoPause: boolean;
  resumeMinutes: string;
}

const connFormOf = (o?: Partial<AdminAccount["options"]> | null): ConnForm => ({
  mode: o?.mode === "browser" ? "browser" : "direct",
  autoPause: o?.auto_pause_on_input ?? true,
  resumeMinutes: String(o?.auto_resume_minutes ?? 5),
});

/** Vira o objeto `options` enviado ao backend (minutos inválidos caem no padrão, 0 = nunca retomar). */
function connOptions(f: ConnForm) {
  const n = Math.floor(Number(f.resumeMinutes));
  return {
    mode: f.mode,
    auto_pause_on_input: f.autoPause,
    auto_resume_minutes: Number.isFinite(n) && n >= 0 ? n : 5,
  };
}

function ConnectionModeFields({ value, onChange }: { value: ConnForm; onChange: (v: ConnForm) => void }) {
  const t = useT();
  const canBrowser = isDesktop() || Boolean(import.meta.env.VITE_MOCK);
  const browserRef = useRef<HTMLButtonElement>(null);
  const directRef = useRef<HTMLButtonElement>(null);

  const onRadioKeyDown = (e: React.KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    if (!canBrowser) {
      onChange({ ...value, mode: "direct" });
      directRef.current?.focus();
      return;
    }
    const next = value.mode === "browser" ? "direct" : "browser";
    onChange({ ...value, mode: next });
    (next === "browser" ? browserRef : directRef).current?.focus();
  };

  return (
    <div className="tile space-y-3 p-3.5">
      <h3 className="text-sm font-semibold text-fg">{t(m.modoConexao)}</h3>
      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t(m.modoConexao)} onKeyDown={onRadioKeyDown}>
        <button
          ref={browserRef}
          type="button"
          role="radio"
          aria-checked={value.mode === "browser"}
          tabIndex={canBrowser && value.mode === "browser" ? 0 : -1}
          className="btn disabled:opacity-50"
          data-active={value.mode === "browser"}
          disabled={!canBrowser}
          title={canBrowser ? undefined : t(m.soDesktop)}
          onClick={() => onChange({ ...value, mode: "browser" })}
        >
          <Monitor className="size-3.5" aria-hidden />
          {t(m.navegador)}
        </button>
        <button
          ref={directRef}
          type="button"
          role="radio"
          aria-checked={value.mode === "direct"}
          tabIndex={!canBrowser || value.mode === "direct" ? 0 : -1}
          className="btn"
          data-active={value.mode === "direct"}
          onClick={() => onChange({ ...value, mode: "direct" })}
        >
          <Globe className="size-3.5" aria-hidden />
          {t(m.conexaoDireta)}
        </button>
        {!canBrowser && <span className="text-xs text-mute">{t(m.soDesktop)}</span>}
      </div>
      <p className="text-xs text-mute">
        {t(m.modoExplica, { canBrowser })}
      </p>
      {value.mode === "browser" && (
        <div className="space-y-3 border-t border-line pt-3">
          <Check2 checked={value.autoPause} onChange={(v) => onChange({ ...value, autoPause: v })}>
            {t(m.pausarAoMexer)}
          </Check2>
          <Labeled label={t(m.retomarApos)} hint={t(m.retomarHint)}>
            <input
              className="field w-28"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={value.resumeMinutes}
              disabled={!value.autoPause}
              onChange={(e) => onChange({ ...value, resumeMinutes: e.target.value })}
            />
          </Labeled>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ adicionar conta (somente navegador)
export function AddAccountDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const t = useT();
  const [canWindow, setCanWindow] = useState<boolean | null>(null);
  const [login, setLogin] = useState<{ id: string; nick: string } | null>(null);
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  useEffect(() => {
    admin
      .loginWindowStatus()
      .then((s) => setCanWindow(s.available))
      .catch(() => setCanWindow(false));
  }, []);

  const openWindow = async () => {
    setOpening(true);
    setError(null);
    setFailed(null);
    try {
      const r = await admin.openLoginWindow();
      setLogin({ id: r.loginId, nick: r.nick });
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setOpening(false);
    }
  };

  const submit = async (skipTest: boolean) => {
    if (!login) return;
    setBusy(true);
    setError(null);
    setFailed(null);
    try {
      const r = await admin.importAccount({
        login_id: login.id,
        options: { mode: "browser", auto_pause_on_input: true, auto_resume_minutes: 5 },
        skip_test: skipTest,
      });
      if (!r.ok) {
        setFailed(r.test?.detail || t(m.testeFalhou));
        return;
      }
      setResult(r);
      onDone();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (result?.account) {
    return (
      <Modal title={t(m.contaAdicionada)} onClose={onClose}>
        <Notice tone="ok">
          {t(m.salvaNoModo, { nick: result.account.nick, nivel: result.test?.level ? String(result.test.level) : "" })}
        </Notice>
        <p className="text-sm text-mute">
          {t(m.reviseAntes)}
        </p>
        {result.warnings?.map((w) => (
          <Notice key={w} tone="warn">
            {w}
          </Notice>
        ))}
        <Notice tone="warn">
          {t(m.naoCliqueSair)}
        </Notice>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="btn"
            onClick={() => {
              onClose();
              openOnboarding(1);
            }}
          >
            {t(m.abrirPasso)}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const targetId = result.account?.id;
              onClose();
              if (targetId) goToTab("navegador", targetId);
            }}
          >
            {t(m.irNavegador)}
          </button>
          <button type="button" className="btn" data-active="true" onClick={onClose}>
            {t(m.concluir)}
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={t(m.adicionarConta)} onClose={onClose}>
      <Notice tone="warn">
        {t(m.fecheOJogo)}
      </Notice>

      <div className="tile space-y-3 p-4">
        <p className="text-sm text-mute">
          {t(m.loginExplica)}
        </p>

        {canWindow === false ? (
          <Notice tone="error">
            {t(m.janelaSoDesktop)}
          </Notice>
        ) : (
          <div className="space-y-3">
            {login && (
              <Notice tone="ok">
                {t(m.autenticada, { nick: login.nick })}
              </Notice>
            )}
            <button type="button" className="btn" data-active={!login} onClick={openWindow} disabled={opening || busy || canWindow === null}>
              <Monitor className="size-4" aria-hidden />
              {opening ? t(m.aguardandoLogin) : login ? t(m.entrarOutra) : t(m.abrirParaEntrar)}
            </button>
          </div>
        )}
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {failed && (
        <Notice tone="error">
          {failed}
          <div className="mt-2">
            <button type="button" className="btn" onClick={() => void submit(true)} disabled={busy}>
              {t(m.salvarMesmoAssim)}
            </button>
          </div>
        </Notice>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {!login && !busy && <span className="mr-auto text-xs text-mute">{t(m.entrePrimeiro)}</span>}
        <button type="button" className="btn" onClick={onClose} disabled={busy}>
          {t(m.cancelar)}
        </button>
        <button type="button" className="btn" data-active="true" onClick={() => void submit(false)} disabled={busy || !login}>
          {busy ? t(m.salvando) : t(m.salvarConta)}
        </button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ editar conta
function EditAccountDialog({ acc, onClose, onDone }: { acc: AdminAccount; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const [conn, setConn] = useState<ConnForm>(() => connFormOf(acc.options));
  const [canWindow, setCanWindow] = useState(false);
  const [relogin, setRelogin] = useState<{ id: string; nick: string } | null>(null);
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    admin
      .loginWindowStatus()
      .then((s) => setCanWindow(s.available))
      .catch(() => setCanWindow(false));
  }, []);

  const before = connOptions(connFormOf(acc.options));
  const after = connOptions(conn);
  const optionsChanged = JSON.stringify(before) !== JSON.stringify(after);
  const hasChanges = optionsChanged || !!relogin;

  const openRelogin = async () => {
    setOpening(true);
    setError(null);
    try {
      const r = await admin.openLoginWindow({ relogin: true });
      setRelogin({ id: r.loginId, nick: r.nick });
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setOpening(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      if (optionsChanged) body.options = after;
      if (relogin) body.login_id = relogin.id;
      if (Object.keys(body).length > 0) await admin.patch(acc.numericId, body);
      onDone();
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t(m.editarNick, { nick: acc.nick })} onClose={onClose} wide>
      <ConnectionModeFields value={conn} onChange={setConn} />
      <p className="tile px-3.5 py-2.5 text-xs text-mute">
        {t(m.automacoesFicam)}
      </p>
      <details className="tile px-3.5 py-3" open={!!acc.blocked || acc.tokenStatus === "invalid"}>
        <summary className="cursor-pointer text-sm font-semibold text-fg">{t(m.refazerLogin)}</summary>
        <div className="mt-3 space-y-3">
          <p className="text-xs text-mute">{t(m.refazerQuando)}</p>
          {relogin && (
            <Notice tone="ok">
              {t(m.novoLogin, { nick: relogin.nick })}
            </Notice>
          )}
          {canWindow ? (
            <button type="button" className="btn" onClick={() => void openRelogin()} disabled={opening || busy}>
              <Monitor className="size-4" aria-hidden />
              {opening ? t(m.aguardandoLogin) : relogin ? t(m.entrarNovamente) : t(m.abrirEntrarDeNovo)}
            </button>
          ) : (
            <p className="text-xs text-mute">{t(m.apenasDesktop)}</p>
          )}
        </div>
      </details>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!hasChanges && !busy && <span className="mr-auto text-xs text-mute">{t(m.semAlteracoes)}</span>}
        <button type="button" className="btn" onClick={onClose} disabled={busy}>
          {t(m.cancelar)}
        </button>
        <button type="button" className="btn" data-active="true" onClick={() => void save()} disabled={busy || !hasChanges}>
          {busy ? t(m.salvando) : t(m.salvarReiniciar)}
        </button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ linha de conta
function AccountRow({ acc, onChanged }: { acc: AdminAccount; onChanged: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const { status, detail } = statusOf(acc);

  useEffect(() => {
    if (msg?.tone !== "ok") return;
    const timer = window.setTimeout(() => setMsg(null), 4000);
    return () => window.clearTimeout(timer);
  }, [msg]);

  const run = async (fn: () => Promise<unknown>, okText?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      onChanged();
      if (okText) setMsg({ tone: "ok", text: okText });
    } catch (e) {
      setMsg({ tone: "error", text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };
  const needsReimport = acc.blocked?.kind === "invalid" || acc.tokenStatus === "invalid";
  const isBrowser = acc.options?.mode === "browser";
  const toggleAccount = () => {
    if (acc.enabled) setConfirmDisable(true);
    else void run(() => admin.patch(acc.numericId, { enabled: true }), t(m.contaLigadaOk));
  };

  return (
    <div className="px-4 py-3.5 sm:px-5">
      <div className="flex items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <AccountStatusPill status={status} />
            <span className="truncate text-base font-semibold">{acc.nick}</span>
            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${isBrowser ? "bg-info/10 text-info" : "bg-tile text-mute"}`}>
              {isBrowser ? <Monitor className="size-3" aria-hidden /> : <Globe className="size-3" aria-hidden />}
              {isBrowser ? t(m.navegador) : t(m.conexaoDireta)}
            </span>
          </div>
          {detail && <p className="mt-1 break-words text-sm text-mute">{detail}</p>}
        </div>
        <div className="hidden shrink-0 flex-wrap gap-1.5 sm:flex">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={toggleAccount}
            aria-label={acc.enabled ? t(m.desligarNick, { nick: acc.nick }) : t(m.ligarNick, { nick: acc.nick })}
          >
            <Power className="size-4" aria-hidden />
            {acc.enabled ? t(m.desligar) : t(m.ligar)}
          </button>
          {acc.enabled && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void run(() => admin.restart(acc.numericId), t(m.contaReiniciadaOk))}
              title={t(m.reiniciarConexao)}
              aria-label={t(m.reiniciarNick, { nick: acc.nick })}
            >
              <RefreshCw className="size-4" aria-hidden />
              {t(m.reiniciar)}
            </button>
          )}
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => setEditing(true)}
            aria-label={t(m.editarNickBtn, { nick: acc.nick })}
          >
            <Pencil className="size-4" aria-hidden />
            {t(m.editar)}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
            aria-label={t(m.removerNick, { nick: acc.nick })}
          >
            <Trash2 className="size-4" aria-hidden />
            {t(m.remover)}
          </button>
        </div>
        <OverflowMenu
          className="shrink-0 sm:hidden"
          label={t(m.acoesNick, { nick: acc.nick })}
          items={[
            {
              icon: Power,
              label: acc.enabled ? t(m.desligar) : t(m.ligar),
              disabled: busy,
              onSelect: toggleAccount,
            },
            acc.enabled && {
              icon: RefreshCw,
              label: t(m.reiniciar),
              disabled: busy,
              onSelect: () => void run(() => admin.restart(acc.numericId), t(m.contaReiniciadaOk)),
            },
            {
              icon: Pencil,
              label: t(m.editar),
              disabled: busy,
              onSelect: () => setEditing(true),
            },
            { kind: "separator", key: "sep" },
            {
              icon: Trash2,
              label: t(m.remover),
              iconClass: "text-danger",
              disabled: busy,
              onSelect: () => setConfirmDelete(true),
            },
          ]}
        />
      </div>
      {needsReimport && (
        <div className="mt-2.5">
          <Notice tone="error">
            {t(m.sessaoNaoAceita)}
          </Notice>
        </div>
      )}
      {acc.state === "PAUSED_COOLDOWN" && EXTERNAL_LOGIN.test(acc.lastReason) && (
        <div className="mt-2.5">
          <Notice tone="warn">{t(m.outroLogin)}</Notice>
        </div>
      )}
      {msg && (
        <div className="mt-2.5">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}
      <AnimatePresence>{editing && <EditAccountDialog acc={acc} onClose={() => setEditing(false)} onDone={onChanged} />}</AnimatePresence>
      {createPortal(
        <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
          <ConfirmDialog
            open={confirmDisable}
            title={t(m.desligarNickQ, { nick: acc.nick })}
            message={t(m.desligarMsg)}
            confirmLabel={t(m.desligar)}
            danger={false}
            busy={busy}
            onCancel={() => setConfirmDisable(false)}
            onConfirm={() =>
              void run(async () => {
                await admin.patch(acc.numericId, { enabled: false });
                setConfirmDisable(false);
              }, t(m.contaDesligadaOk))
            }
          />
          <ConfirmDialog
            open={confirmDelete}
            title={t(m.removerNickQ, { nick: acc.nick })}
            message={t(m.removerMsg)}
            confirmLabel={t(m.remover)}
            busy={busy}
            onCancel={() => setConfirmDelete(false)}
            onConfirm={() =>
              void run(async () => {
                await admin.remove(acc.numericId);
                setConfirmDelete(false);
              })
            }
          />
        </div>,
        document.body,
      )}
    </div>
  );
}

// ------------------------------------------------------------------ configurações do jogo
const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Bloco com título e, à direita, um selo de estado opcional. */
function Group({ title, badge, children }: { title: string; badge?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-fg">{title}</h3>
        {badge}
      </div>
      {children}
    </div>
  );
}

function fmtNotifTime(ts: number) {
  const d = new Date(ts);
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const clock = d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  if (diff < 60) return tr(m.agora, { clock });
  const min = Math.floor(diff / 60);
  if (min < 60) return tr(m.haMin, { clock, n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return tr(m.haH, { clock, n: h });
  return d.toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" }) + " " + clock;
}

const NOTIF_TONE: Record<NotificationItem["level"], string> = {
  error: "bg-danger/10 text-danger",
  warn: "bg-warning/10 text-warning",
  ok: "bg-success/10 text-success",
  info: "bg-tile text-fg",
};

function NotificationCenterPanel({ onChanged }: { onChanged?: () => void }) {
  const t = useT();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await admin.notifications(100);
      setItems(res.items);
      setUnread(res.unreadCount);
    } catch {
      /* ignora erro transitório */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  const markAllRead = async () => {
    setBusy(true);
    try {
      await admin.markNotificationsRead();
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const clearAll = async () => {
    setBusy(true);
    try {
      await admin.clearNotifications();
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-mute">
          {t(m.alertasDesc)}
        </span>
        <div className="flex items-center gap-1.5">
          {unread > 0 && (
            <button type="button" className="btn text-xs" disabled={busy} onClick={() => void markAllRead()}>
              <Check className="size-3.5" aria-hidden />
              {t(m.marcarLidas, { n: unread })}
            </button>
          )}
          {items.length > 0 && (
            <button type="button" className="btn text-xs" disabled={busy} onClick={() => void clearAll()}>
              <Trash2 className="size-3.5" aria-hidden />
              {t(m.limpar)}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <p className="py-6 text-center text-sm text-mute">{t(m.carregandoAlertas)}</p>
      ) : items.length === 0 ? (
        <div className="tile py-8 text-center text-sm text-mute">
          {t(m.nenhumAlerta)}
          <br />
          <span className="text-xs">{t(m.nenhumAlertaHint)}</span>
        </div>
      ) : (
        <ul className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
          {items.map((n) => (
            <li
              key={n.id}
              className={`rounded-lg px-3 py-2.5 text-xs sm:text-sm ${NOTIF_TONE[n.level]} ${n.read ? "opacity-70" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 font-semibold">
                  {!n.read && <span className="mr-1.5 inline-block size-2 rounded-full bg-brand align-middle" />}
                  {n.title}
                </div>
                <span className="tnum shrink-0 text-[11px] opacity-75">{fmtNotifTime(n.ts)}</span>
              </div>
              {n.message && <p className="mt-1 whitespace-pre-wrap text-xs text-fg/90">{n.message.replace(/\*\*/g, "")}</p>}
              {n.fields && n.fields.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-fg/80">
                  {n.fields.map((f, idx) => (
                    <span key={idx}>
                      <b className="opacity-80">{f.name}:</b> {f.value.replace(/\*\*/g, "")}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NotificationsModal({
  onClose,
  onChanged,
  initialTab = "alerts",
}: {
  onClose: () => void;
  onChanged?: () => void;
  initialTab?: "alerts" | "channels";
}) {
  const t = useT();
  const [tab, setTab] = useState<"alerts" | "channels">(initialTab);
  const uid = useId();
  const alertsTabId = `${uid}-tab-alerts`;
  const channelsTabId = `${uid}-tab-channels`;
  const alertsPanelId = `${uid}-panel-alerts`;
  const channelsPanelId = `${uid}-panel-channels`;
  const alertsRef = useRef<HTMLButtonElement>(null);
  const channelsRef = useRef<HTMLButtonElement>(null);

  const onTabKeyDown = (e: React.KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next: "alerts" | "channels" =
      e.key === "Home"
        ? "alerts"
        : e.key === "End"
          ? "channels"
          : tab === "alerts"
            ? "channels"
            : "alerts";
    setTab(next);
    (next === "alerts" ? alertsRef : channelsRef).current?.focus();
  };

  return (
    <Modal title={t(m.centralNotif)} onClose={onClose} wide>
      <div className="flex gap-1.5" role="tablist" aria-label={t(m.centralNotif)} onKeyDown={onTabKeyDown}>
        <button
          ref={alertsRef}
          id={alertsTabId}
          type="button"
          role="tab"
          aria-selected={tab === "alerts"}
          aria-controls={alertsPanelId}
          tabIndex={tab === "alerts" ? 0 : -1}
          data-active={tab === "alerts"}
          onClick={() => setTab("alerts")}
          className="btn"
        >
          {t(m.centralAlertas)}
        </button>
        <button
          ref={channelsRef}
          id={channelsTabId}
          type="button"
          role="tab"
          aria-selected={tab === "channels"}
          aria-controls={channelsPanelId}
          tabIndex={tab === "channels" ? 0 : -1}
          data-active={tab === "channels"}
          onClick={() => setTab("channels")}
          className="btn"
        >
          {t(m.canais)}
        </button>
      </div>
      <div
        role="tabpanel"
        id={tab === "alerts" ? alertsPanelId : channelsPanelId}
        aria-labelledby={tab === "alerts" ? alertsTabId : channelsTabId}
      >
        {tab === "alerts" ? <NotificationCenterPanel onChanged={onChanged} /> : <GlobalForm mode="channels" />}
      </div>
    </Modal>
  );
}

/**
 * Ajustes do jogo, em dois lugares sem repetir nada:
 * "channels" (Central de Notificações → Canais): Discord, Telegram, avisos do Mercado e relatório diário;
 * "general" (Contas e jogo → Conexão e notificações): canais, reconexão, fuso e servidor.
 */
function GlobalForm({
  mode,
  onOpenChannels,
  refreshKey = 0,
}: {
  mode: "channels" | "general";
  onOpenChannels?: () => void;
  refreshKey?: number;
}) {
  const t = useT();
  const loc = locale();
  const channels = mode === "channels";
  const [s, setS] = useState<GlobalSettings | null>(null);
  const hasLoadedRef = useRef(false);
  const [wait, setWait] = useState("5"); // minutos de espera após login em outro lugar (texto: dá para apagar e digitar)
  const [waitErr, setWaitErr] = useState<string | null>(null);
  const [wsUrl, setWsUrl] = useState("");
  const [wsErr, setWsErr] = useState<string | null>(null);
  const [confirmWs, setConfirmWs] = useState<string | null>(null);
  const [hook, setHook] = useState<string | null>(null); // null = não está editando o webhook do Discord
  const [hookErr, setHookErr] = useState<string | null>(null);
  const [tgWizard, setTgWizard] = useState<"token" | "chat" | null>(null); // null = assistente do Telegram fechado
  const [confirmRemove, setConfirmRemove] = useState<"discord" | "telegram" | null>(null);
  const [savedKey, setSavedKey] = useState<"wait" | "tz" | "ws" | "market" | "report" | null>(null);
  const [tzErr, setTzErr] = useState<string | null>(null);
  const [marketErr, setMarketErr] = useState<string | null>(null);
  const [reportErr, setReportErr] = useState<string | null>(null);
  const [discordMsg, setDiscordMsg] = useState<{ tone: "ok" | "warn" | "error"; text: string } | null>(null);
  const [tgMsg, setTgMsg] = useState<{ tone: "ok" | "warn" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  /** Erro ao carregar as configurações (não some sozinho como os avisos temporários). */
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const savingWaitRef = useRef<number | null>(null);
  const uid = useId();
  const waitErrId = `${uid}-wait-err`;
  const wsErrId = `${uid}-ws-err`;
  const hookInputId = `${uid}-discord-hook`;
  const hookErrId = `${uid}-discord-err`;

  const applyLoaded = (g: GlobalSettings, resetInputs: boolean) => {
    setS(g);
    if (resetInputs) {
      setWait(String(g.external_login_wait_min));
      setWsUrl(g.ws_url);
    }
  };

  const load = useCallback(() => {
    setLoadErr(null);
    admin
      .settings()
      .then((g) => {
        const first = !hasLoadedRef.current;
        hasLoadedRef.current = true;
        applyLoaded(g, first);
      })
      .catch((e) => setLoadErr(errMsg(e)));
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useEffect(() => {
    if (!savedKey) return;
    const timer = window.setTimeout(() => setSavedKey(null), 3000);
    return () => window.clearTimeout(timer);
  }, [savedKey]);

  useEffect(() => {
    if (discordMsg?.tone !== "ok") return;
    const timer = window.setTimeout(() => setDiscordMsg(null), 5000);
    return () => window.clearTimeout(timer);
  }, [discordMsg]);

  useEffect(() => {
    if (tgMsg?.tone !== "ok") return;
    const timer = window.setTimeout(() => setTgMsg(null), 5000);
    return () => window.clearTimeout(timer);
  }, [tgMsg]);

  const saveWait = useCallback(
    async (n: number) => {
      if (savingWaitRef.current === n) return;
      savingWaitRef.current = n;
      setWaitErr(null);
      try {
        const updated = await admin.saveSettings({ external_login_wait_min: n });
        setS(updated);
        setWait(String(updated.external_login_wait_min));
        setSavedKey("wait");
      } catch (e) {
        setWaitErr(errMsg(e));
      } finally {
        if (savingWaitRef.current === n) savingWaitRef.current = null;
      }
    },
    [],
  );

  // Auto-save com debounce para o tempo de espera quando o número é válido.
  useEffect(() => {
    if (!s || channels) return;
    const trimmed = wait.trim();
    if (!trimmed) return;
    const n = Number(trimmed);
    if (!Number.isInteger(n) || n < 1 || n > 1440) {
      setWaitErr(tr(m.esperaInvalida));
      return;
    }
    setWaitErr(null);
    if (n === s.external_login_wait_min) return;
    const timer = window.setTimeout(() => {
      void saveWait(n);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [wait, s, channels, saveWait]);

  if (!s) {
    // Falhou ao carregar: mostra o erro (e como tentar de novo) em vez de "Carregando…" para sempre.
    if (loadErr) {
      return (
        <div className={`space-y-3 py-4 ${channels ? "" : "px-4 sm:px-5"}`}>
          <Notice tone="error">{loadErr}</Notice>
          <button type="button" className="btn" onClick={load}>
            {t(m.tentarDeNovo)}
          </button>
        </div>
      );
    }
    return <p className={`py-4 text-sm text-mute ${channels ? "" : "px-4 sm:px-5"}`}>{t(m.carregando)}</p>;
  }

  const discordActive = s.hasWebhook && s.discord_enabled;
  const telegramActive = s.hasTelegram && s.telegram_enabled;
  const notifierActive = s.hasNotifier ?? (discordActive || telegramActive);

  if (!channels) {
    const wsDirty = wsUrl.trim() !== s.ws_url;
    const commitWaitNow = () => {
      const trimmed = wait.trim();
      const n = Number(trimmed);
      if (!trimmed || !Number.isInteger(n) || n < 1 || n > 1440) {
        setWaitErr(t(m.esperaInvalida));
        return;
      }
      setWaitErr(null);
      if (n !== s.external_login_wait_min) void saveWait(n);
    };

    const saveTz = async (tz: string) => {
      setTzErr(null);
      try {
        const updated = await admin.saveSettings({ report_tz: tz });
        setS(updated);
        setSavedKey("tz");
      } catch (e) {
        setTzErr(errMsg(e));
      }
    };

    const requestWsSave = () => {
      const next = wsUrl.trim() || s.defaultWsUrl;
      if (!(next.startsWith("ws://") || next.startsWith("wss://"))) {
        setWsErr(t(m.servidorInvalido));
        return;
      }
      setWsErr(null);
      setConfirmWs(next);
    };

    const confirmWsSave = async () => {
      if (!confirmWs) return;
      setBusy(true);
      setWsErr(null);
      try {
        const updated = await admin.saveSettings({ ws_url: confirmWs });
        setS(updated);
        setWsUrl(updated.ws_url);
        setConfirmWs(null);
        setSavedKey("ws");
      } catch (e) {
        setWsErr(errMsg(e));
        setConfirmWs(null);
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="divide-y divide-line">
        <SettingRow
          label={t(m.notifDiscordTelegram)}
          hint={t(m.notifHint)}
          side={
            <>
              <Chip on={notifierActive} label={notifierActive ? t(m.ativo) : t(m.desligado)} />
              <button type="button" className="btn" onClick={onOpenChannels}>
                <Bell className="size-4" aria-hidden />
                {t(m.abrirCanais)}
              </button>
            </>
          }
        />
        <SettingRow
          label={t(m.reconectarDepois)}
          hint={t(m.reconectarHint)}
          side={
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="field w-24"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1440}
                  value={wait}
                  onChange={(e) => setWait(e.target.value)}
                  onBlur={commitWaitNow}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitWaitNow();
                    }
                  }}
                  aria-label={t(m.minutosEspera)}
                  aria-invalid={Boolean(waitErr)}
                  aria-describedby={waitErr ? waitErrId : undefined}
                />
                <span className="text-sm text-mute">{t(m.minutos)}</span>
                {savedKey === "wait" && !waitErr && <SavedBadge label={t(m.salvo)} />}
              </div>
              {waitErr && (
                <p id={waitErrId} role="alert" className="text-xs text-danger">
                  {waitErr}
                </p>
              )}
            </div>
          }
        />
        <div className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] sm:items-start sm:gap-6 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-fg">{t(m.fuso)}</span>
              {savedKey === "tz" && <SavedBadge label={t(m.salvo)} />}
            </div>
            <span className="mt-1 block text-xs text-mute">{t(m.fusoHint)}</span>
            {tzErr && (
              <div className="mt-2">
                <Notice tone="error">{tzErr}</Notice>
              </div>
            )}
          </div>
          <TimeZonePicker
            value={s.report_tz}
            systemTz={s.system_tz || Intl.DateTimeFormat().resolvedOptions().timeZone}
            onChange={(tz) => void saveTz(tz)}
          />
        </div>
        <details className="group px-4 py-4 sm:px-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">
              <span className="block text-sm font-medium text-fg">{t(m.avancado)}</span>
              <span className="mt-1 block text-xs text-mute">{t(m.avancadoHint)}</span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-mute transition-transform duration-150 group-open:rotate-180" aria-hidden />
          </summary>
          <form
            className="mt-4 grid gap-3 sm:max-w-xl"
            onSubmit={(e) => {
              e.preventDefault();
              requestWsSave();
            }}
            noValidate
          >
            <Labeled label={t(m.servidorJogo)} hint={t(m.servidorHint, { url: s.defaultWsUrl })}>
              <input
                className="field w-full"
                value={wsUrl}
                onChange={(e) => {
                  setWsUrl(e.target.value);
                  setWsErr(null);
                }}
                aria-invalid={Boolean(wsErr)}
                aria-describedby={wsErr ? wsErrId : undefined}
              />
            </Labeled>
            {wsErr && (
              <p id={wsErrId} role="alert" className="text-xs text-danger">
                {wsErr}
              </p>
            )}
            {(wsDirty || savedKey === "ws") && (
              <div className="flex flex-wrap items-center gap-2">
                {wsDirty && (
                  <>
                    <button type="submit" className="btn" data-active="true" disabled={busy}>
                      {busy ? t(m.salvando) : t(m.salvar)}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        setWsUrl(s.ws_url);
                        setWsErr(null);
                      }}
                    >
                      {t(m.descartar)}
                    </button>
                  </>
                )}
                {savedKey === "ws" && <SavedBadge label={t(m.salvo)} />}
              </div>
            )}
          </form>
        </details>

        {createPortal(
          <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            <ConfirmDialog
              open={confirmWs !== null}
              title={t(m.confirmarServidorQ)}
              message={confirmWs ? t(m.confirmarServidorMsg, { url: confirmWs }) : ""}
              confirmLabel={t(m.salvarReiniciarContas)}
              danger={false}
              busy={busy}
              onCancel={() => !busy && setConfirmWs(null)}
              onConfirm={() => void confirmWsSave()}
            />
          </div>,
          document.body,
        )}
      </div>
    );
  }

  const runChannel = async (
    setChannelMsg: (v: { tone: "ok" | "warn" | "error"; text: string } | null) => void,
    fn: () => Promise<void>,
    okText: string,
  ) => {
    setBusy(true);
    setChannelMsg(null);
    try {
      await fn();
      setChannelMsg({ tone: "ok", text: okText });
    } catch (e) {
      setChannelMsg({ tone: "error", text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const saveWebhook = async () => {
    const url = (hook ?? "").trim();
    if (!DISCORD_WEBHOOK_RE.test(url)) {
      setHookErr(t(m.webhookInvalido));
      return;
    }
    setBusy(true);
    setHookErr(null);
    setDiscordMsg(null);
    try {
      const updated = await admin.saveSettings({ discord_webhook: url, discord_enabled: true });
      setS(updated);
      setHook(null);
      try {
        await admin.testWebhook("discord");
        setDiscordMsg({ tone: "ok", text: t(m.webhookSalvoTeste) });
      } catch (e) {
        setDiscordMsg({ tone: "warn", text: t(m.webhookSalvoTesteFalhou, { e: errMsg(e) }) });
      }
    } catch (e) {
      setHookErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const saveMarket = async (patch: Record<string, unknown>) => {
    setBusy(true);
    setMarketErr(null);
    try {
      setS(await admin.saveSettings(patch));
      setSavedKey("market");
    } catch (e) {
      setMarketErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const saveReportHour = async (hour: number) => {
    setBusy(true);
    setReportErr(null);
    try {
      setS(await admin.saveSettings({ report_hour: hour }));
      setSavedKey("report");
    } catch (e) {
      setReportErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const activeTz = s.report_tz || s.system_tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const activeTzLabel = displayCity(activeTz, loc);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="tile space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-fg">Discord (webhook)</h3>
            <Chip on={discordActive} label={s.hasWebhook ? (s.discord_enabled ? t(m.ativo) : t(m.pausado)) : t(m.desligado)} />
          </div>
          {s.hasWebhook && (
            <div className="space-y-1">
              <Check2
                checked={s.discord_enabled}
                onChange={(v) =>
                  void runChannel(
                    setDiscordMsg,
                    async () => setS(await admin.saveSettings({ discord_enabled: v })),
                    v ? t(m.discordAtivado) : t(m.discordPausado),
                  )
                }
              >
                {t(m.receberDiscord)}
              </Check2>
              {s.webhookHint && <p className="pl-6 text-xs text-mute">Webhook: {fmtWebhookHint(s.webhookHint)}</p>}
            </div>
          )}
          <ChannelGuide defaultOpen={!s.hasWebhook} configured={s.hasWebhook} />
          {hook === null ? (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                className="btn !px-2 !py-1.5 !text-xs"
                onClick={() => {
                  setHook("");
                  setHookErr(null);
                  setDiscordMsg(null);
                }}
              >
                {s.hasWebhook ? t(m.trocarWebhook) : t(m.configurarDiscord)}
              </button>
              {s.hasWebhook && (
                <>
                  <button
                    type="button"
                    className="btn !px-2 !py-1.5 !text-xs"
                    disabled={busy}
                    onClick={() =>
                      void runChannel(setDiscordMsg, () => admin.testWebhook("discord").then(() => undefined), t(m.testeDiscord))
                    }
                  >
                    {t(m.enviarTeste)}
                  </button>
                  <button type="button" className="btn !px-2 !py-1.5 !text-xs" onClick={() => setConfirmRemove("discord")}>
                    {t(m.remover)}
                  </button>
                </>
              )}
            </div>
          ) : (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void saveWebhook();
              }}
              noValidate
            >
              <label htmlFor={hookInputId} className="label block">
                {t(m.webhookUrlLabel)}
              </label>
              <input
                id={hookInputId}
                className="field w-full"
                type="text"
                spellCheck={false}
                value={hook}
                onChange={(e) => {
                  const v = e.target.value;
                  setHook(v);
                  if (hookErr && DISCORD_WEBHOOK_RE.test(v.trim())) setHookErr(null);
                }}
                placeholder="https://discord.com/api/webhooks/…"
                autoComplete="off"
                autoFocus
                aria-invalid={Boolean(hookErr)}
                aria-describedby={hookErr ? hookErrId : undefined}
              />
              {hookErr && (
                <p id={hookErrId} role="alert" className="text-xs text-danger">
                  {hookErr}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                <button type="submit" className="btn" data-active="true" disabled={busy || !hook.trim()}>
                  {busy ? t(m.salvando) : t(m.salvar)}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    setHook(null);
                    setHookErr(null);
                  }}
                >
                  {t(m.cancelar)}
                </button>
              </div>
            </form>
          )}
          {discordMsg && <Notice tone={discordMsg.tone}>{discordMsg.text}</Notice>}
        </div>

        <div className="tile space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-fg">Telegram (bot)</h3>
            <Chip on={telegramActive} label={s.hasTelegram ? (s.telegram_enabled ? t(m.ativo) : t(m.pausado)) : t(m.desligado)} />
          </div>
          {s.hasTelegram && (
            <div className="space-y-1">
              <Check2
                checked={s.telegram_enabled}
                onChange={(v) =>
                  void runChannel(
                    setTgMsg,
                    async () => setS(await admin.saveSettings({ telegram_enabled: v })),
                    v ? t(m.telegramAtivado) : t(m.telegramPausado),
                  )
                }
              >
                {t(m.receberTelegram)}
              </Check2>
              <p className="break-all pl-6 text-xs text-mute">
                Chat: {s.telegram_chat_id} · Bot: {s.telegramTokenHint}
              </p>
            </div>
          )}
          {tgWizard ? (
            <TelegramWizard key={tgWizard} startAt={tgWizard} onSaved={(g) => setS(g)} onClose={() => setTgWizard(null)} />
          ) : (
            <>
              {!s.hasTelegram && (
                <p className="text-xs leading-relaxed text-mute">
                  {t(m.assistente3)}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {s.hasTelegram ? (
                  <>
                    <button type="button" className="btn !px-2.5 !py-1.5 !text-xs" onClick={() => setTgWizard("chat")} title={t(m.trocarConversaTitle)}>
                      {t(m.trocarConversa)}
                    </button>
                    <button type="button" className="btn !px-2.5 !py-1.5 !text-xs" onClick={() => setTgWizard("token")}>
                      {t(m.trocarBot)}
                    </button>
                    <button
                      type="button"
                      className="btn !px-2.5 !py-1.5 !text-xs"
                      disabled={busy}
                      onClick={() =>
                        void runChannel(setTgMsg, () => admin.testWebhook("telegram").then(() => undefined), t(m.testeTelegram))
                      }
                    >
                      {t(m.enviarTeste)}
                    </button>
                    <button type="button" className="btn !px-2.5 !py-1.5 !text-xs" onClick={() => setConfirmRemove("telegram")}>
                      {t(m.remover)}
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn" data-active="true" onClick={() => setTgWizard("token")}>
                    {t(m.configurarTelegram)}
                  </button>
                )}
              </div>
            </>
          )}
          {tgMsg && <Notice tone={tgMsg.tone}>{tgMsg.text}</Notice>}
        </div>
      </div>

      <div className="tile space-y-2 p-3.5">
        <p className="text-xs font-semibold text-fg">{t(m.oQueEnvia)}</p>
        <ul className="grid gap-1 text-xs text-mute sm:grid-cols-2">
          <li>• {t(m.evShiny)}</li>
          <li>• {t(m.evCapturas)}</li>
          <li>• {t(m.evQuedas)}</li>
          <li>• {t(m.evRaros)}</li>
          <li>• {t(m.evMercado)}</li>
          <li>• {t(m.evRelatorio)}</li>
        </ul>
        <p className="border-t border-line pt-2 text-xs text-mute">{t(m.usarAmbos)}</p>
      </div>

      <Group
        title={t(m.avisosMercado)}
        badge={
          <div className="flex items-center gap-2">
            {savedKey === "market" && <SavedBadge label={t(m.salvo)} />}
            <Chip
              on={notifierActive && (s.alert_sell || s.alert_sold)}
              label={notifierActive ? (s.alert_sell || s.alert_sold ? t(m.ativo) : t(m.desligado)) : t(m.precisaCanal)}
            />
          </div>
        }
      >
        <div className="space-y-3">
          <Check2 checked={s.alert_sold} onChange={(v) => void saveMarket({ alert_sold: v })}>
            {t(m.avisarVendido)}
          </Check2>
          <Check2 checked={s.alert_sell} onChange={(v) => void saveMarket({ alert_sell: v })}>
            {t(m.avisarCaro)}
          </Check2>
          {s.alert_sell && (
            <label className="flex items-center justify-between gap-3 pl-6 text-sm">
              {t(m.caroPeloMenos)}
              <select
                className="field"
                value={s.alert_sell_pct}
                disabled={busy}
                onChange={(e) => void saveMarket({ alert_sell_pct: Number(e.target.value) })}
              >
                {[15, 20, 30, 50, 75, 100].map((p) => (
                  <option key={p} value={p}>
                    {t(m.acimaMedia, { p })}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="text-xs text-mute">{t(m.precoComparado)}</p>
          {marketErr && <Notice tone="error">{marketErr}</Notice>}
        </div>
      </Group>

      <Group title={t(m.relatorioDiario)} badge={savedKey === "report" ? <SavedBadge label={t(m.salvo)} /> : undefined}>
        <div className="space-y-1.5">
          <label className="flex items-center justify-between gap-3 text-sm">
            {t(m.horarioRelatorio)}
            <select
              className="field"
              value={s.report_hour}
              disabled={busy}
              onChange={(e) => void saveReportHour(Number(e.target.value))}
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-mute">{t(m.relatorioTzHint, { tz: activeTzLabel })}</p>
          {reportErr && <Notice tone="error">{reportErr}</Notice>}
        </div>
      </Group>

      {createPortal(
        <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
          <ConfirmDialog
            open={confirmRemove !== null}
            title={confirmRemove === "telegram" ? t(m.removerTelegramQ) : t(m.removerWebhookQ)}
            message={
              confirmRemove === "telegram"
                ? t(m.removerTelegramMsg)
                : t(m.removerWebhookMsg)
            }
            confirmLabel={t(m.remover)}
            busy={busy}
            onCancel={() => setConfirmRemove(null)}
            onConfirm={() => {
              const target = confirmRemove;
              if (!target) return;
              void runChannel(
                target === "telegram" ? setTgMsg : setDiscordMsg,
                async () => {
                  if (target === "telegram") {
                    setS(await admin.saveSettings({ telegram_bot_token: "", telegram_chat_id: "" }));
                  } else {
                    setS(await admin.saveSettings({ discord_webhook: "" }));
                  }
                  setConfirmRemove(null);
                },
                target === "telegram" ? t(m.telegramRemovido) : t(m.webhookRemovido),
              );
            }}
          />
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Tela de ajustes do PokéIdle (contas, conexão/notificações do jogo e idioma dos itens). */
export function GameSettingsView() {
  const t = useT();
  const [data, setData] = useState<{ max: number | null; accounts: AdminAccount[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [channelsOpen, setChannelsOpen] = useState(false);
  const [settingsEpoch, setSettingsEpoch] = useState(0);

  const load = useCallback(async () => {
    try {
      setData(await admin.accounts());
      setError(null);
    } catch (e) {
      if (e instanceof AuthError) location.reload(); // sessão expirou: volta para a tela de login
      else setError(errMsg(e));
    }
  }, []);

  useEffect(() => {
    void load();
    const i = setInterval(() => void load(), 4000);
    return () => clearInterval(i);
  }, [load]);

  const full = Boolean(data?.max && data.accounts.length >= data.max);

  return (
    <div className="max-w-4xl space-y-8 sm:space-y-10">
      <SettingsSection
        id="cfg-contas"
        title={
          <>
            {t(m.contas)}
            {data && (
              <span className="tnum ml-2 font-sans text-sm font-medium text-mute">
                {data.accounts.length}
                {data.max ? t(m.deMax, { max: data.max }) : ""}
              </span>
            )}
          </>
        }
        description={t(m.contasDesc)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {full && <span className="text-xs font-medium text-mute">{t(m.limiteCurto, { max: data?.max })}</span>}
            <button type="button" className="btn" data-active="true" onClick={() => setAdding(true)} disabled={full}>
              <Plus className="size-4" aria-hidden />
              {t(m.adicionarConta)}
            </button>
          </div>
        }
      >
        {full && <p className="text-sm text-mute">{t(m.limiteContas, { max: data?.max })}</p>}
        {error && <Notice tone="error">{error}</Notice>}
        {data && (
          <div className="card divide-y divide-line">
            {data.accounts.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-mute">
                {t(m.nenhumaConta)}
              </p>
            ) : (
              data.accounts.map((a) => <AccountRow key={a.id} acc={a} onChanged={load} />)
            )}
          </div>
        )}
      </SettingsSection>

      <SettingsSection id="cfg-geral" title={t(m.conexaoNotif)} description={t(m.conexaoNotifDesc)}>
        <div className="card">
          <GlobalForm mode="general" refreshKey={settingsEpoch} onOpenChannels={() => setChannelsOpen(true)} />
        </div>
      </SettingsSection>

      <AnimatePresence>{adding && <AddAccountDialog onClose={() => setAdding(false)} onDone={load} />}</AnimatePresence>
      <AnimatePresence>
        {channelsOpen && (
          <NotificationsModal
            initialTab="channels"
            onClose={() => {
              setChannelsOpen(false);
              setSettingsEpoch((n) => n + 1);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
