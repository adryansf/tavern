import { DONATE_URL, LICENSE_URL, SOURCE_URL } from "@/lib/about";
import { AppearanceSection } from "@/components/AppearanceSection";
import { LanguageSection } from "@/components/LanguageSection";
import { motion } from "framer-motion";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { useScrollLock } from "@/lib/scrollLock";
import { Heart, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { authApi, call } from "@/lib/admin";
import { isDesktop } from "@/lib/transport";
import type { PrivacyTelemetryState } from "@/lib/transport";
import { setRendererDiagnostics } from "@/lib/diagnostics";
import { msgs, tr, useT } from "@/lib/i18n";

const m = msgs({
  erroInesperado: { pt: "Erro inesperado", en: "Unexpected error", es: "Error inesperado" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  ativo: { pt: "ativo", en: "on", es: "activo" },
  desativado: { pt: "desativado", en: "off", es: "desactivado" },
  minimo8: {
    pt: "A nova senha mestra precisa ter pelo menos 8 caracteres.",
    en: "The new master password must be at least 8 characters long.",
    es: "La nueva contraseña maestra debe tener al menos 8 caracteres.",
  },
  diferentes: { pt: "As senhas não são iguais.", en: "The passwords don't match.", es: "Las contraseñas no coinciden." },
  alteradaDesktop: {
    pt: "Senha mestra alterada. O cofre foi recriptografado com a nova senha.",
    en: "Master password changed. The vault was re-encrypted with the new password.",
    es: "Contraseña maestra cambiada. La bóveda se volvió a cifrar con la nueva contraseña.",
  },
  alteradaWeb: {
    pt: "Senha mestra alterada. Outras janelas do painel abertas precisarão entrar de novo.",
    en: "Master password changed. Other open dashboard windows will need to sign in again.",
    es: "Contraseña maestra cambiada. Las demás ventanas abiertas del panel tendrán que iniciar sesión de nuevo.",
  },
  senhaMestra: { pt: "Senha mestra", en: "Master password", es: "Contraseña maestra" },
  senhaMestraHint: {
    pt: "Criptografa os tokens das contas e as chaves de notificação neste computador. Não pode ser recuperada.",
    en: "Encrypts account tokens and notification keys on this computer. It can't be recovered.",
    es: "Cifra los tokens de las cuentas y las claves de notificación en este equipo. No se puede recuperar.",
  },
  definir: { pt: "Definir senha mestra", en: "Set master password", es: "Definir contraseña maestra" },
  alterar: { pt: "Alterar senha mestra", en: "Change master password", es: "Cambiar contraseña maestra" },
  atual: { pt: "Senha mestra atual", en: "Current master password", es: "Contraseña maestra actual" },
  nova: { pt: "Nova senha mestra", en: "New master password", es: "Nueva contraseña maestra" },
  min8Hint: { pt: "Mínimo de 8 caracteres.", en: "At least 8 characters.", es: "Mínimo de 8 caracteres." },
  repita: { pt: "Repita a nova senha mestra", en: "Repeat the new master password", es: "Repite la nueva contraseña maestra" },
  salvando: { pt: "Salvando…", en: "Saving…", es: "Guardando…" },
  salvar: { pt: "Salvar senha mestra", en: "Save master password", es: "Guardar contraseña maestra" },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  bloquearPainel: { pt: "Bloquear o painel", en: "Lock the dashboard", es: "Bloquear el panel" },
  sessao: { pt: "Sessão", en: "Session", es: "Sesión" },
  bloquearHint: {
    pt: "As contas continuam conectadas, mas o painel só volta a abrir com a senha mestra (a menos que ela esteja lembrada neste computador).",
    en: "Accounts stay connected, but the dashboard only opens again with the master password (unless it's remembered on this computer).",
    es: "Las cuentas siguen conectadas, pero el panel solo vuelve a abrirse con la contraseña maestra (a menos que esté recordada en este equipo).",
  },
  sessaoHint: { pt: "Encerra a sessão nesta janela.", en: "Signs out in this window.", es: "Cierra la sesión en esta ventana." },
  bloquearAgora: { pt: "Bloquear agora", en: "Lock now", es: "Bloquear ahora" },
  sair: { pt: "Sair", en: "Sign out", es: "Cerrar sesión" },
  seguranca: { pt: "Segurança", en: "Security", es: "Seguridad" },
  segurancaDesc: { pt: "Senha mestra e bloqueio do painel.", en: "Master password and dashboard lock.", es: "Contraseña maestra y bloqueo del panel." },
  sobre: { pt: "Sobre", en: "About", es: "Acerca de" },
  versao: { pt: "Versão {v}", en: "Version {v}", es: "Versión {v}" },
  sobreTexto: {
    pt: () => (
      <>
        O Tavern é <b className="text-fg">gratuito</b>, sem plano pago nem recurso bloqueado. Dados das contas e do jogo ficam neste computador. Estatísticas de uso e relatórios de erros são opcionais e só são enviados se você os habilitar em Privacidade.
      </>
    ),
    en: () => (
      <>
        Tavern is <b className="text-fg">free</b>, with no paid plan or locked features. Game account data stays on this computer. Usage analytics and error reports are optional and are sent only if you enable them in Privacy.
      </>
    ),
    es: () => (
      <>
        Tavern es <b className="text-fg">gratuito</b>, sin plan de pago ni funciones bloqueadas. Los datos de cuentas y juegos permanecen en este equipo. Las estadísticas de uso y los informes de errores son opcionales y solo se envían si los activas en Privacidad.
      </>
    ),
  },
  apoiar: { pt: "Apoiar o projeto", en: "Support the project", es: "Apoyar el proyecto" },
  licenca: {
    pt: (v: { license: string; source: string }) => (
      <>
        © 2026 Adryan Freitas. O Tavern é software livre: você pode redistribuí-lo e modificá-lo nos termos da{" "}
        <a className="text-brand underline" href={v.license} target="_blank" rel="noreferrer">GNU General Public License, versão 3</a> ou posterior.
        É distribuído <b className="text-fg">sem nenhuma garantia</b>. <a className="text-brand underline" href={v.source} target="_blank" rel="noreferrer">Código-fonte</a>.
      </>
    ),
    en: (v: { license: string; source: string }) => (
      <>
        © 2026 Adryan Freitas. Tavern is free software: you can redistribute and modify it under the terms of the{" "}
        <a className="text-brand underline" href={v.license} target="_blank" rel="noreferrer">GNU General Public License, version 3</a> or later.
        It comes with <b className="text-fg">absolutely no warranty</b>. <a className="text-brand underline" href={v.source} target="_blank" rel="noreferrer">Source code</a>.
      </>
    ),
    es: (v: { license: string; source: string }) => (
      <>
        © 2026 Adryan Freitas. Tavern es software libre: puedes redistribuirlo y modificarlo según los términos de la{" "}
        <a className="text-brand underline" href={v.license} target="_blank" rel="noreferrer">GNU General Public License, versión 3</a> o posterior.
        Se distribuye <b className="text-fg">sin ninguna garantía</b>. <a className="text-brand underline" href={v.source} target="_blank" rel="noreferrer">Código fuente</a>.
      </>
    ),
  },
  privacidade: { pt: "Privacidade e dados de uso", en: "Privacy and usage data", es: "Privacidad y datos de uso" },
  privacidadeDesc: {
    pt: "Envios opcionais para ajudar a entender o uso e corrigir falhas. Desativados até você escolher.",
    en: "Optional reports that help understand usage and fix issues. Off until you choose.",
    es: "Informes opcionales para entender el uso y corregir fallos. Desactivados hasta que elijas.",
  },
  resumoAviso: {
    pt: "Responsável: Adryan Freitas. A finalidade é medir o uso geral e corrigir falhas. Cada envio é opcional, usa o provedor indicado ao lado e pode ser revogado aqui, sem limitar o app. Abra o aviso completo antes de escolher para ver dados, destinos, retenção e seus direitos.",
    en: "Controller: Adryan Freitas. The purpose is to measure general usage and fix issues. Each report is optional, uses the provider named beside it and can be withdrawn here without limiting the app. Open the full notice to review data, destinations, retention and your rights before choosing.",
    es: "Responsable: Adryan Freitas. La finalidad es medir el uso general y corregir fallos. Cada envío es opcional, usa el proveedor indicado al lado y puede revocarse aquí sin limitar la aplicación. Abre el aviso completo para revisar los datos, destinos, conservación y tus derechos antes de elegir.",
  },
  analytics: { pt: "Estatísticas de uso (PostHog)", en: "Usage analytics (PostHog)", es: "Estadísticas de uso (PostHog)" },
  analyticsDesc: {
    pt: "Envia abertura do app, atividade diária, versão e sistema. Não envia dados do jogo, contas ou credenciais.",
    en: "Sends app opens, daily activity, version and operating system. It does not send game, account or credential data.",
    es: "Envía aperturas, actividad diaria, versión y sistema operativo. No envía datos del juego, cuentas ni credenciales.",
  },
  diagnostics: { pt: "Relatórios de erros (Sentry)", en: "Error reports (Sentry)", es: "Informes de errores (Sentry)" },
  diagnosticsDesc: {
    pt: "Envia tipo e localização técnica de erros para corrigir falhas. Mensagens, URLs, dados locais e conteúdo do jogo são removidos.",
    en: "Sends error type and technical location to fix issues. Messages, URLs, local data and game content are removed.",
    es: "Envía el tipo y la ubicación técnica de errores para corregir fallos. Se eliminan mensajes, URL, datos locales y contenido del juego.",
  },
  providerOff: {
    pt: "Esta função não está configurada nesta versão do aplicativo.",
    en: "This feature is not configured in this build of the app.",
    es: "Esta función no está configurada en esta versión de la aplicación.",
  },
  avisoPrivacidade: { pt: "Aviso de privacidade e termos", en: "Privacy notice and terms", es: "Aviso de privacidad y términos" },
  controladora: {
    pt: (v: { name: string; email: string }) => <>Controlador: <b className="text-fg">{v.name}</b>. Contato: <a className="text-brand underline" href={`mailto:${v.email}`}>{v.email}</a>.</>,
    en: (v: { name: string; email: string }) => <>Controller: <b className="text-fg">{v.name}</b>. Contact: <a className="text-brand underline" href={`mailto:${v.email}`}>{v.email}</a>.</>,
    es: (v: { name: string; email: string }) => <>Responsable: <b className="text-fg">{v.name}</b>. Contacto: <a className="text-brand underline" href={`mailto:${v.email}`}>{v.email}</a>.</>,
  },
  coletaAnalytics: {
    pt: "Com sua autorização, o PostHog recebe um identificador aleatório da instalação, eventos de abertura/atividade, data e hora, versão do Tavern, plataforma, arquitetura e metadados técnicos do SDK. A geolocalização por IP fica desativada.",
    en: "With your permission, PostHog receives a random installation identifier, app open/activity events, their date and time, Tavern version, platform, architecture and SDK technical metadata. IP geolocation is disabled.",
    es: "Con tu permiso, PostHog recibe un identificador aleatorio de instalación, eventos de apertura/actividad, fecha y hora, versión de Tavern, plataforma, arquitectura y metadatos técnicos del SDK. La geolocalización por IP está desactivada.",
  },
  coletaSentry: {
    pt: "Com sua autorização, o Sentry recebe classe e rastreamento técnico de erros, versão do app, sistema, metadados do SDK e o mesmo identificador aleatório para atender pedidos de exclusão. Não coletamos gravação de tela, capturas, rastreamento de sessão ou variáveis locais.",
    en: "With your permission, Sentry receives error class and technical stack, app version, operating system, SDK metadata and the same random identifier to support deletion requests. We do not collect screen recordings, screenshots, session tracking or local variables.",
    es: "Con tu permiso, Sentry recibe la clase y traza técnica de errores, versión de la app, sistema operativo, metadatos del SDK y el mismo identificador aleatorio para atender solicitudes de eliminación. No recopilamos grabaciones, capturas, seguimiento de sesión ni variables locales.",
  },
  redeTecnica: {
    pt: "Os projetos estão configurados para descartar o endereço IP: ele chega aos provedores na conexão de rede, mas não é guardado com os eventos. Os eventos não incluem nome, e-mail, nick ou credenciais do jogo.",
    en: "The projects are configured to discard the IP address: it reaches the providers with the network connection but is not stored with the events. Events do not include your name, email, game nickname or game credentials.",
    es: "Los proyectos están configurados para descartar la dirección IP: llega a los proveedores con la conexión de red, pero no se guarda con los eventos. Los eventos no incluyen nombre, correo, apodo ni credenciales del juego.",
  },

  destino: {
    pt: (v: { analytics: string; diagnostics: string }) => <>Destinos: PostHog <code>{v.analytics || "não configurado"}</code>; Sentry <code>{v.diagnostics || "não configurado"}</code>. Os dois guardam os dados nos <b className="text-fg">Estados Unidos</b>: ao ativar cada opção, você consente com essa transferência internacional (LGPD, art. 33, VIII), que também é amparada pelos termos de tratamento de dados dos provedores.</>,
    en: (v: { analytics: string; diagnostics: string }) => <>Destinations: PostHog <code>{v.analytics || "not configured"}</code>; Sentry <code>{v.diagnostics || "not configured"}</code>. Both store the data in the <b className="text-fg">United States</b>: by enabling each option you consent to this international transfer (Brazilian LGPD, art. 33, VIII), which is also covered by the providers' data processing terms.</>,
    es: (v: { analytics: string; diagnostics: string }) => <>Destinos: PostHog <code>{v.analytics || "no configurado"}</code>; Sentry <code>{v.diagnostics || "no configurado"}</code>. Ambos guardan los datos en los <b className="text-fg">Estados Unidos</b>: al activar cada opción consientes esta transferencia internacional (LGPD de Brasil, art. 33, VIII), también amparada por los términos de tratamiento de datos de los proveedores.</>,
  },

  periodo: {
    pt: "Retenção: eventos de uso ficam até 1 ano no PostHog e relatórios de erro até 30 dias no Sentry; depois são apagados pelos provedores. Para confirmar, acessar, corrigir ou excluir dados, escreva ao contato acima (canal do encarregado) e informe o ID de referência mostrado nesta tela.",
    en: "Retention: usage events are kept for up to 1 year in PostHog and error reports for up to 30 days in Sentry, after which the providers delete them. To confirm, access, correct or delete data, write to the contact above (data protection contact) and include the reference ID shown here.",
    es: "Conservación: los eventos de uso se guardan hasta 1 año en PostHog y los informes de errores hasta 30 días en Sentry; después los proveedores los eliminan. Para confirmar, acceder, corregir o eliminar datos, escribe al contacto anterior (canal del encargado) e incluye el ID de referencia mostrado aquí.",
  },

  escolhaLivre: {
    pt: "A escolha é opcional e pode ser alterada a qualquer momento. Recusar ou revogar não limita nenhum recurso do Tavern. A revogação interrompe novos envios; solicitações já transmitidas podem ainda estar em processamento pelo provedor.",
    en: "This choice is optional and can be changed at any time. Refusing or withdrawing does not limit Tavern features. Withdrawal stops new reports; requests already sent may still be processed by the provider.",
    es: "La elección es opcional y puede cambiarse en cualquier momento. Rechazar o revocar no limita las funciones de Tavern. La revocación detiene nuevos envíos; las solicitudes ya transmitidas podrían seguir procesándose.",
  },
  dadosLocais: {
    pt: "Os dados das contas, tokens, inventários e configurações do jogo permanecem neste computador e não são enviados por esta telemetria. O Tavern é destinado a maiores de 18 anos. É independente e não é afiliado aos jogos ou titulares de suas marcas; use-o respeitando as regras de cada jogo.",
    en: "Game account data, tokens, inventories and settings remain on this computer and are not sent through this telemetry. Tavern is intended for people aged 18 or over. It is independent and is not affiliated with the games or trademark owners; use it in accordance with each game's rules.",
    es: "Los datos de cuentas, tokens, inventarios y ajustes del juego permanecen en este equipo y no se envían mediante esta telemetría. Tavern está destinado a mayores de 18 años. Es independiente y no está afiliado a los juegos ni a sus titulares de marcas; úsalo respetando las reglas de cada juego.",
  },

  termosUso: { pt: "Termos de uso do Tavern", en: "Tavern terms of use", es: "Términos de uso de Tavern" },
  termosTexto: {
    pt: "O Tavern é fornecido por Adryan Freitas como um aplicativo independente, destinado a maiores de 18 anos. Você é responsável pelas contas e ações realizadas nos jogos conectados; respeite as regras e limites de cada serviço. Jogos, protocolos e recursos de terceiros podem mudar e deixar de funcionar. O aplicativo pode ter falhas ou indisponibilidades; mantenha cópias de segurança dos dados locais importantes. Nada nestes termos limita direitos obrigatórios previstos na legislação aplicável. O Tavern não é afiliado aos titulares dos jogos ou marcas citados.",
    en: "Tavern is provided by Adryan Freitas as an independent application intended for people aged 18 or over. You are responsible for accounts and actions in connected games; follow each service's rules and limits. Third-party games, protocols and features may change or stop working. The app may have bugs or become unavailable; keep backups of important local data. Nothing in these terms limits mandatory rights under applicable law. Tavern is not affiliated with the owners of referenced games or marks.",
    es: "Tavern es proporcionado por Adryan Freitas como aplicación independiente, destinada a mayores de 18 años. Eres responsable de las cuentas y acciones realizadas en los juegos conectados; respeta las reglas y límites de cada servicio. Los juegos, protocolos y funciones de terceros pueden cambiar o dejar de funcionar. La aplicación puede tener fallos o no estar disponible; conserva copias de seguridad de los datos locales importantes. Nada en estos términos limita derechos obligatorios conforme a la legislación aplicable. Tavern no está afiliado a los titulares de los juegos o marcas mencionados.",
  },
  idReferencia: { pt: "ID de referência para pedidos de privacidade", en: "Reference ID for privacy requests", es: "ID de referencia para solicitudes de privacidad" },
  salvoEm: { pt: "Escolha registrada em", en: "Choice saved on", es: "Elección guardada el" },
  falhaPrivacidade: { pt: "Não foi possível salvar sua escolha de privacidade.", en: "Could not save your privacy choice.", es: "No se pudo guardar tu elección de privacidad." },
});

const EASE = [0.22, 1, 0.36, 1] as const;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : tr(m.erroInesperado));

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const t = useT();
  useScrollLock();
  useHideDeckViews(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:items-center sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      role="presentation"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
        className={`dialog my-auto w-full p-4 sm:p-5 ${wide ? "max-w-2xl" : "max-w-lg"}`}
      >
        {/* Cabeçalho fixo no topo: o X continua à mão mesmo rolando uma janela comprida (celular). */}
        <div className="sticky top-0 z-10 -mx-4 -mt-4 flex items-center justify-between gap-3 rounded-t-[14px] border-b border-line bg-surface px-4 py-2.5 sm:-mx-5 sm:-mt-5 sm:px-5">
          <h2 className="min-w-0 truncate text-lg font-bold leading-tight">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t(m.fechar)} title={t(m.fechar)} className="btn !min-h-10 !min-w-10 shrink-0 border-transparent !bg-transparent !px-0 text-mute hover:!bg-raised hover:text-fg">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="mt-4 space-y-4">{children}</div>
      </motion.div>
    </motion.div>
  );
}

export function Notice({ tone, children }: { tone: "warn" | "error" | "ok"; children: React.ReactNode }) {
  const cls =
    tone === "ok"
      ? "bg-success/10 text-success"
      : tone === "error"
        ? "bg-danger/10 text-danger"
        : "bg-warning/10 text-warning";
  return (
    <div className={`flex gap-2 rounded-lg px-3 py-2.5 text-sm ${cls}`} role={tone === "error" ? "alert" : undefined}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

export function Labeled({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="label block">{label}</span>
      {children}
      {hint && <span className="block text-xs text-mute">{hint}</span>}
    </label>
  );
}

export function Check2({ checked, onChange, children, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-2 text-sm ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
      <input type="checkbox" className="size-4 accent-brand" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

/** Selo pequeno: aceso (verde) = ativo; apagado = inativo. Mesmo visual do selo de status. */
export function Chip({ on, label }: { on: boolean; label: string }) {
  const t = useT();
  return (
    <span
      title={`${label}: ${on ? t(m.ativo) : t(m.desativado)}`}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium transition-colors ${
        on ? "bg-success/10 text-success" : "bg-raised text-mute"
      }`}
    >
      <span className={`size-1.5 rounded-full ${on ? "bg-success" : "bg-mute/70"}`} />
      {label}
    </span>
  );
}

/** Linha de configuração dentro do cartão da seção: rótulo e explicação à esquerda, controle à direita. */
export function SettingRow({ label, hint, side, children }: { label: React.ReactNode; hint?: React.ReactNode; side?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="px-4 py-4 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
        <div className="min-w-0 sm:max-w-xl">
          <div className="text-sm font-medium text-fg">{label}</div>
          {hint && <p className="mt-1 text-xs leading-relaxed text-mute">{hint}</p>}
        </div>
        {side && <div className="flex shrink-0 flex-wrap items-center gap-2">{side}</div>}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ segurança
function SecurityGroup() {
  const t = useT();
  const desktop = isDesktop();
  const [passwordSet, setPasswordSet] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    authApi.status().then((s) => setPasswordSet(s.passwordSet)).catch(() => setPasswordSet(null));
  }, []);

  const save = async () => {
    if (f.next.length < 8) return setMsg({ ok: false, text: t(m.minimo8) });
    if (f.next !== f.again) return setMsg({ ok: false, text: t(m.diferentes) });
    setBusy(true);
    setMsg(null);
    try {
      await authApi.changePassword(passwordSet ? f.current : null, f.next);
      setPasswordSet(true);
      setOpen(false);
      setF({ current: "", next: "", again: "" });
      setMsg({ ok: true, text: desktop ? t(m.alteradaDesktop) : t(m.alteradaWeb) });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="divide-y divide-line">
      <SettingRow
        label={t(m.senhaMestra)}
        hint={t(m.senhaMestraHint)}
        side={
          !open && (
            <button className="btn" onClick={() => { setOpen(true); setMsg(null); }}>
              {passwordSet === false ? t(m.definir) : t(m.alterar)}
            </button>
          )
        }
      >
      {open && (
        <div className="grid gap-3 sm:max-w-md">
          {passwordSet && (
            <Labeled label={t(m.atual)}>
              <input className="field w-full" type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
            </Labeled>
          )}
          <Labeled label={t(m.nova)} hint={t(m.min8Hint)}>
            <input className="field w-full" type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" />
          </Labeled>
          <Labeled label={t(m.repita)}>
            <input className="field w-full" type="password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} autoComplete="new-password" />
          </Labeled>
          <div className="flex gap-1.5">
            <button className="btn" data-active="true" disabled={busy} onClick={save}>
              {busy ? t(m.salvando) : t(m.salvar)}
            </button>
            <button className="btn" onClick={() => setOpen(false)} disabled={busy}>
              {t(m.cancelar)}
            </button>
          </div>
        </div>
      )}
      </SettingRow>
      {!open && (
        <SettingRow
          label={desktop ? t(m.bloquearPainel) : t(m.sessao)}
          hint={
            desktop
              ? t(m.bloquearHint)
              : t(m.sessaoHint)
          }
          side={
            <button
              className="btn"
              onClick={async () => {
                await authApi.logout().catch(() => undefined);
                location.reload();
              }}
            >
              {desktop ? t(m.bloquearAgora) : t(m.sair)}
            </button>
          }
        />
      )}
      {msg && (
        <div className="px-4 py-4 sm:px-5">
          <Notice tone={msg.ok ? "ok" : "error"}>{msg.text}</Notice>
        </div>
      )}
    </div>
  );
}

/** Seção da página: título e uma linha de explicação fora do cartão, ações à direita. */
export function SettingsSection({ id, title, description, actions, children }: { id: string; title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3" aria-labelledby={id}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={id} className="section-title">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-mute">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function PrivacyDataGroup() {
  const t = useT();
  const [state, setState] = useState<PrivacyTelemetryState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    void window.tavern?.privacy?.get().then((next) => setState(next)).catch(() => setError(true));
  }, []);

  const change = async (key: "analytics" | "diagnostics", enabled: boolean) => {
    if (!state || busy || !window.tavern?.privacy) return;
    const choices = { ...state.choices, [key]: enabled };
    setBusy(true);
    setError(false);
    try {
      const next = await window.tavern.privacy.update(choices);
      if (!next) throw new Error("privacy settings unavailable");
      setState(next);
      await setRendererDiagnostics(next.diagnosticsAvailable && next.choices.diagnostics);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  if (!isDesktop()) return null;
  return (
    <SettingsSection id="cfg-privacidade" title={t(m.privacidade)} description={t(m.privacidadeDesc)}>
      <div className="card divide-y divide-line">
        {!state ? (
          <div className="px-4 py-4 text-sm text-mute">{error ? t(m.falhaPrivacidade) : "…"}</div>
        ) : (
          <>
            <p className="px-4 py-4 text-sm leading-relaxed text-mute sm:px-5">{t(m.resumoAviso)}</p>
            <SettingRow label={t(m.analytics)} hint={state.analyticsAvailable ? t(m.analyticsDesc) : t(m.providerOff)}>
              <Check2 checked={state.choices.analytics} disabled={!state.analyticsAvailable || busy} onChange={(value) => void change("analytics", value)}>
                {t(m.analytics)}
              </Check2>
            </SettingRow>
            <SettingRow label={t(m.diagnostics)} hint={state.diagnosticsAvailable ? t(m.diagnosticsDesc) : t(m.providerOff)}>
              <Check2 checked={state.choices.diagnostics} disabled={!state.diagnosticsAvailable || busy} onChange={(value) => void change("diagnostics", value)}>
                {t(m.diagnostics)}
              </Check2>
            </SettingRow>
            {error && <div className="px-4 py-3 text-sm text-danger sm:px-5">{t(m.falhaPrivacidade)}</div>}
            {state.consentUpdatedAt && <div className="px-4 py-3 text-xs text-mute sm:px-5">{t(m.salvoEm)} {new Date(state.consentUpdatedAt).toLocaleString()}.</div>}
            {state.referenceId && (
              <div className="px-4 py-3 text-xs text-mute sm:px-5">
                {t(m.idReferencia)}: <code className="select-all break-all text-fg">{state.referenceId}</code>
              </div>
            )}
          </>
        )}
      </div>
      {state && (
        <details open className="card group px-4 py-4 text-sm text-mute sm:px-5">
          <summary className="cursor-pointer font-semibold text-fg">{t(m.avisoPrivacidade)}</summary>
          <div className="mt-4 space-y-3 leading-relaxed">
            <p>{t(m.controladora, { name: state.controller, email: state.contact })}</p>
            <p>{t(m.coletaAnalytics)}</p>
            <p>{t(m.coletaSentry)}</p>
            <p>{t(m.redeTecnica)}</p>
            <p>{t(m.destino, { analytics: state.analyticsHost, diagnostics: state.diagnosticsHost })}</p>
            <p>{t(m.periodo)}</p>
            <p>{t(m.escolhaLivre)}</p>
            <p>{t(m.dadosLocais)}</p>
            <p>
              <a className="text-brand underline" href="https://posthog.com/privacy" target="_blank" rel="noreferrer">PostHog</a>
              {" · "}
              <a className="text-brand underline" href="https://sentry.io/privacy/" target="_blank" rel="noreferrer">Sentry</a>
              {" · "}
              <a className="text-brand underline" href="https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm" target="_blank" rel="noreferrer">LGPD</a>
            </p>
            <details className="rounded-lg bg-raised px-3 py-2">
              <summary className="cursor-pointer font-semibold text-fg">{t(m.termosUso)}</summary>
              <p className="mt-2">{t(m.termosTexto)}</p>
              <p className="mt-2">{t(m.controladora, { name: state.controller, email: state.contact })}</p>
            </details>
          </div>
        </details>
      )}
    </SettingsSection>
  );
}

/** Configurações gerais do sistema (aparência, idioma, segurança, privacidade e sobre). */
export function SettingsView() {
  const t = useT();
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    call<{ version?: string }>("GET", "/api/host/info")
      .then((r) => setVersion(r.version && r.version !== "dev" ? r.version : null))
      .catch(() => setVersion(null));
  }, []);

  return (
    <div className="max-w-4xl space-y-8 sm:space-y-10">
      <AppearanceSection />
      <LanguageSection />


      <SettingsSection id="cfg-seguranca" title={t(m.seguranca)} description={t(m.segurancaDesc)}>
        <div className="card">
          <SecurityGroup />
        </div>
      </SettingsSection>

      <PrivacyDataGroup />

      <SettingsSection id="cfg-sobre" title={t(m.sobre)}>
        <div className="card flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <div className="max-w-prose space-y-1 text-sm text-mute">
            <p>{t(m.sobreTexto)}</p>
            <p className="text-xs">{t(m.licenca, { license: LICENSE_URL, source: SOURCE_URL })}</p>
            {version && <p className="tnum text-xs">{t(m.versao, { v: version })}</p>}
          </div>
          {DONATE_URL && (
            <a className="btn" data-active="true" href={DONATE_URL} target="_blank" rel="noreferrer">
              <Heart className="size-4" aria-hidden />
              {t(m.apoiar)}
            </a>
          )}
        </div>
      </SettingsSection>
    </div>
  );
}
