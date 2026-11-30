import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, ExternalLink, Loader2, MessageCircle, RefreshCw, Send, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Notice } from "@/components/SettingsView";
import { admin, type GlobalSettings, type TelegramBot, type TelegramChat } from "@/lib/admin";
import { msgs, tr, useT, type StrMsg } from "@/lib/i18n";

/**
 * Assistente do Telegram em 3 passos:
 *   1. Token: a pessoa cria o bot no @BotFather e cola o token; o app valida (getMe) e mostra o @ do bot.
 *   2. Conversa: a pessoa manda "oi" ao bot; o app procura sozinho (getUpdates a cada poucos segundos).
 *   3. Confirmar: "Enviar os avisos para Fulano?". Salva token + Chat ID e manda uma mensagem de teste.
 * `startAt="chat"` pula o token e usa o bot já salvo (trocar só a conversa).
 */
type Step = "token" | "chat" | "confirm" | "done";
const STEPS: { id: Exclude<Step, "done">; label: StrMsg }[] = [
  { id: "token", label: { pt: "Bot", en: "Bot", es: "Bot" } },
  { id: "chat", label: { pt: "Conversa", en: "Chat", es: "Chat" } },
  { id: "confirm", label: { pt: "Confirmar", en: "Confirm", es: "Confirmar" } },
];
const POLL_MS = 2500;
const POLL_GIVE_UP_MS = 3 * 60_000;

const errText = (e: unknown) => (e instanceof Error ? e.message : tr(m.erro));

const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="rounded bg-raised px-1 py-0.5 font-mono text-[11px] text-fg">{children}</code>
);

const m = msgs({
  erro: { pt: "Algo deu errado. Tente de novo.", en: "Something went wrong. Try again.", es: "Algo salió mal. Inténtalo de nuevo." },
  etapas: { pt: "Etapas", en: "Steps", es: "Pasos" },
  privada: { pt: "Conversa privada", en: "Private chat", es: "Chat privado" },
  canal: { pt: "Canal", en: "Channel", es: "Canal" },
  grupo: { pt: "Grupo", en: "Group", es: "Grupo" },
  tokenIntro: {
    pt: (v: { link: React.ReactNode }) => (
      <>
        No Telegram, abra o{" "}
        {v.link}
        , toque em <b className="text-fg">Iniciar</b> e envie <Code>/newbot</Code>. Escolha um nome e um usuário que termine em <Code>bot</Code>.
      </>
    ),
    en: (v: { link: React.ReactNode }) => (
      <>
        In Telegram, open{" "}
        {v.link}
        , tap <b className="text-fg">Start</b> and send <Code>/newbot</Code>. Pick a name and a username ending in <Code>bot</Code>.
      </>
    ),
    es: (v: { link: React.ReactNode }) => (
      <>
        En Telegram, abre{" "}
        {v.link}
        , toca <b className="text-fg">Iniciar</b> y envía <Code>/newbot</Code>. Elige un nombre y un usuario que termine en <Code>bot</Code>.
      </>
    ),
  },
  tokenCole: {
    pt: "Ele responde com o token do bot. Copie e cole aqui:",
    en: "It replies with the bot token. Copy it and paste it here:",
    es: "Te responde con el token del bot. Cópialo y pégalo aquí:",
  },
  tokenAria: { pt: "Token do bot", en: "Bot token", es: "Token del bot" },
  botOk: {
    pt: (v: { u: string }) => <>Bot <b>@{v.u}</b> encontrado.</>,
    en: (v: { u: string }) => <>Bot <b>@{v.u}</b> found.</>,
    es: (v: { u: string }) => <>Bot <b>@{v.u}</b> encontrado.</>,
  },
  abraBot: {
    pt: <>Agora abra o seu bot e toque em <b className="text-fg">Iniciar</b> (ou mande um “oi”). O app encontra a conversa sozinho.</>,
    en: <>Now open your bot and tap <b className="text-fg">Start</b> (or send a “hi”). The app finds the chat on its own.</>,
    es: <>Ahora abre tu bot y toca <b className="text-fg">Iniciar</b> (o envía un “hola”). La app encuentra el chat sola.</>,
  },
  abrirNoTelegram: { pt: "Abrir @{u} no Telegram", en: "Open @{u} in Telegram", es: "Abrir @{u} en Telegram" },
  esperando: { pt: "Esperando a sua mensagem…", en: "Waiting for your message…", es: "Esperando tu mensaje…" },
  nenhuma: { pt: "Nenhuma mensagem chegou ainda.", en: "No message has arrived yet.", es: "Todavía no llegó ningún mensaje." },
  procurar: { pt: "Procurar de novo", en: "Search again", es: "Buscar de nuevo" },
  grupoDica: {
    pt: (v: { u: string }) => <>Quer num grupo? Adicione o bot ao grupo e envie lá <Code>/start@{v.u}</Code>.</>,
    en: (v: { u: string }) => <>Want it in a group? Add the bot to the group and send <Code>/start@{v.u}</Code> there.</>,
    es: (v: { u: string }) => <>¿Lo quieres en un grupo? Añade el bot al grupo y envía ahí <Code>/start@{v.u}</Code>.</>,
  },
  seuBot: { pt: "seu_bot", en: "your_bot", es: "tu_bot" },
  digitar: { pt: "Prefiro digitar o Chat ID", en: "I'd rather type the Chat ID", es: "Prefiero escribir el Chat ID" },
  chatPh: { pt: "123456789, -100… ou @canal", en: "123456789, -100… or @channel", es: "123456789, -100… o @canal" },
  salvar: { pt: "Salvar", en: "Save", es: "Guardar" },
  qual: { pt: "Para qual conversa enviar os avisos?", en: "Which chat should get the alerts?", es: "¿A qué chat enviar los avisos?" },
  encontramos: { pt: "Encontramos esta conversa:", en: "We found this chat:", es: "Encontramos este chat:" },
  encontradas: { pt: "Conversas encontradas", en: "Chats found", es: "Chats encontrados" },
  confirmarTexto: {
    pt: (v: { t: string }) => <>Confirmar envia os avisos para <b className="text-fg">{v.t}</b> e manda uma mensagem de teste agora.</>,
    en: (v: { t: string }) => <>Confirming sends alerts to <b className="text-fg">{v.t}</b> and sends a test message now.</>,
    es: (v: { t: string }) => <>Al confirmar, los avisos irán a <b className="text-fg">{v.t}</b> y se enviará un mensaje de prueba ahora.</>,
  },
  configurado: { pt: "Telegram configurado!", en: "Telegram is set up!", es: "¡Telegram configurado!" },
  testeFalhou: {
    pt: "Salvo, mas a mensagem de teste falhou: {e}",
    en: "Saved, but the test message failed: {e}",
    es: "Guardado, pero el mensaje de prueba falló: {e}",
  },
  testeOk: {
    pt: "Enviamos uma mensagem de teste. Confira no Telegram.",
    en: "We sent a test message. Check Telegram.",
    es: "Enviamos un mensaje de prueba. Revisa Telegram.",
  },
  continuar: { pt: "Continuar", en: "Continue", es: "Continuar" },
  voltar: { pt: "Voltar", en: "Back", es: "Volver" },
  confirmarEnviar: { pt: "Confirmar e enviar teste", en: "Confirm and send test", es: "Confirmar y enviar prueba" },
  naoEssa: { pt: "Não é essa", en: "Not this one", es: "No es este" },
  concluir: { pt: "Concluir", en: "Done", es: "Listo" },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
});

function Stepper({ step }: { step: Step }) {
  const t = useT();
  const cur = step === "done" ? STEPS.length : STEPS.findIndex((s) => s.id === step);
  return (
    <ol className="flex items-center gap-1" aria-label={t(m.etapas)}>
      {STEPS.flatMap((s, i) => {
        const done = i < cur;
        const on = i === cur;
        const item = (
          <li key={s.id} className="flex shrink-0 items-center gap-1" aria-current={on ? "step" : undefined}>
            <span
              className={`tnum flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors ${
                done ? "bg-success text-void" : on ? "bg-brand text-void" : "bg-tile text-mute"
              }`}
            >
              {done ? <Check className="size-3" aria-hidden /> : i + 1}
            </span>
            <span className={`text-xs font-semibold ${on ? "text-fg" : "text-mute"}`}>{t(s.label)}</span>
          </li>
        );
        if (i >= STEPS.length - 1) return [item];
        return [
          item,
          <li key={`${s.id}-line`} aria-hidden="true" className={`h-px min-w-2 flex-1 ${done ? "bg-success/60" : "bg-line"}`} />,
        ];
      })}
    </ol>
  );
}

const chatKind = (c: TelegramChat): StrMsg =>
  c.type === "private" ? m.privada : c.type === "channel" ? m.canal : m.grupo;

export function TelegramWizard({
  startAt = "token",
  onSaved,
  onClose,
}: {
  startAt?: "token" | "chat";
  onSaved: (s: GlobalSettings) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [step, setStep] = useState<Step>(startAt);
  const [token, setToken] = useState("");
  const [bot, setBot] = useState<TelegramBot | null>(null);
  const [chats, setChats] = useState<TelegramChat[]>([]);
  const [pick, setPick] = useState<string>("");
  const [ignored, setIgnored] = useState<Set<string>>(new Set()); // "não sou eu": espera uma conversa nova
  const [waiting, setWaiting] = useState<"polling" | "gave_up">("polling");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [testWarn, setTestWarn] = useState("");
  const [manual, setManual] = useState<string | null>(null);
  const tok = () => token.trim() || undefined; // vazio = o servidor usa o bot já salvo

  // Trocar só a conversa: busca o @ do bot salvo para mostrar o link.
  useEffect(() => {
    if (startAt !== "chat") return;
    admin
      .telegramBot()
      .then((r) => setBot(r.bot))
      .catch((e) => setErr(errText(e)));
  }, [startAt]);

  const checkToken = async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await admin.telegramBot(token.trim());
      setBot(r.bot);
      setStep("chat");
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  // Passo 2: procura a conversa sozinho enquanto a pessoa manda o "oi".
  const ignoredRef = useRef(ignored);
  ignoredRef.current = ignored;
  useEffect(() => {
    if (step !== "chat" || waiting !== "polling") return;
    let alive = true;
    let timer = 0;
    const started = Date.now();
    const tick = async () => {
      try {
        const r = await admin.telegramChats(tok());
        if (!alive) return;
        const fresh = r.chats.filter((c) => !ignoredRef.current.has(c.id));
        if (fresh.length > 0) {
          setErr("");
          setChats(fresh);
          setPick(fresh[0]!.id);
          setStep("confirm");
          return;
        }
      } catch (e) {
        if (!alive) return;
        setErr(errText(e));
      }
      if (Date.now() - started > POLL_GIVE_UP_MS) {
        setWaiting("gave_up");
        return;
      }
      timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, waiting]);

  const save = async (chatId: string) => {
    setBusy(true);
    setErr("");
    setTestWarn("");
    try {
      const payload: Record<string, unknown> = { telegram_chat_id: chatId, telegram_enabled: true };
      if (token.trim()) payload.telegram_bot_token = token.trim();
      onSaved(await admin.saveSettings(payload));
      try {
        await admin.testWebhook("telegram");
      } catch (e) {
        setTestWarn(errText(e));
      }
      setStep("done");
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const notMe = () => {
    setIgnored((prev) => new Set([...prev, ...chats.map((c) => c.id)]));
    setChats([]);
    setWaiting("polling");
    setStep("chat");
  };

  const chosen = chats.find((c) => c.id === pick);
  const botLink = bot?.username ? `https://t.me/${bot.username}` : "";

  return (
    <div className="space-y-3 rounded-well border border-line p-3">
      <Stepper step={step} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -8 }}
          transition={{ duration: 0.15 }}
          className="space-y-3"
        >
          {step === "token" && (
            <>
              <div className="space-y-1 text-xs leading-relaxed text-mute">
                <p>
                  {t(m.tokenIntro, {
                    link: (
                      <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-brand hover:underline">
                        @BotFather <ExternalLink className="size-3" aria-hidden />
                      </a>
                    ),
                  })}
                </p>
                <p>{t(m.tokenCole)}</p>
              </div>
              <input
                className="field w-full"
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && token.trim() && !busy && void checkToken()}
                placeholder="123456789:ABCdef…"
                aria-label={t(m.tokenAria)}
                autoComplete="off"
                autoFocus
              />
            </>
          )}

          {step === "chat" && (
            <>
              {bot && (
                <p className="flex items-center gap-1.5 text-xs text-success">
                  <Check className="size-3.5" aria-hidden />
                  {t(m.botOk, { u: bot.username })}
                </p>
              )}
              <div className="space-y-2 text-xs leading-relaxed text-mute">
                <p>{t(m.abraBot)}</p>
                {botLink && (
                  <a href={botLink} target="_blank" rel="noreferrer" className="btn w-full justify-center" data-active="true">
                    <MessageCircle className="size-4" aria-hidden />
                    {t(m.abrirNoTelegram, { u: bot!.username })}
                  </a>
                )}
              </div>
              {waiting === "polling" ? (
                <p className="flex items-center gap-2 rounded-lg bg-tile px-3 py-2 text-xs text-mute" role="status">
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-brand" aria-hidden />
                  {t(m.esperando)}
                </p>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-tile px-3 py-2 text-xs text-mute">
                  <span>{t(m.nenhuma)}</span>
                  <button type="button" className="btn" onClick={() => setWaiting("polling")}>
                    <RefreshCw className="size-3.5" aria-hidden />
                    {t(m.procurar)}
                  </button>
                </div>
              )}
              <p className="flex gap-1.5 text-xs leading-relaxed text-mute">
                <Users className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>{t(m.grupoDica, { u: bot?.username || t(m.seuBot) })}</span>
              </p>
              {manual === null ? (
                <button type="button" className="text-xs text-mute underline-offset-2 hover:text-fg hover:underline" onClick={() => setManual("")}>
                  {t(m.digitar)}
                </button>
              ) : (
                <div className="flex gap-1.5">
                  <input
                    className="field min-w-0 flex-1"
                    value={manual}
                    onChange={(e) => setManual(e.target.value)}
                    placeholder={t(m.chatPh)}
                    aria-label="Chat ID"
                    autoComplete="off"
                  />
                  <button type="button" className="btn" data-active="true" disabled={busy || !manual.trim()} onClick={() => void save(manual.trim())}>
                    {t(m.salvar)}
                  </button>
                </div>
              )}
            </>
          )}

          {step === "confirm" && chosen && (
            <>
              <p className="text-sm text-fg">{chats.length > 1 ? t(m.qual) : t(m.encontramos)}</p>
              <div className="space-y-1.5" role="radiogroup" aria-label={t(m.encontradas)}>
                {chats.map((c) => {
                  const on = c.id === pick;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPick(c.id)}
                      className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                        on ? "border-brand bg-brand/10" : "border-line bg-tile hover:border-line-strong"
                      }`}
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-raised text-sm font-bold text-fg">
                        {c.type === "private" ? c.title.slice(0, 1).toUpperCase() : <Users className="size-4" aria-hidden />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-fg">{c.title}</span>
                        <span className="block truncate text-xs text-mute">
                          {t(chatKind(c))}
                          {c.username && ` · @${c.username}`}
                        </span>
                      </span>
                      {on && <Check className="size-4 shrink-0 text-brand" aria-hidden />}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-mute">{t(m.confirmarTexto, { t: chosen.title })}</p>
            </>
          )}

          {step === "done" && (
            <div className="space-y-2" role="status">
              <Notice tone="ok">
                <p className="font-semibold">{t(m.configurado)}</p>
                {!testWarn && <p className="mt-0.5 text-xs">{t(m.testeOk)}</p>}
              </Notice>
              {testWarn && <Notice tone="warn">{t(m.testeFalhou, { e: testWarn })}</Notice>}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {err && (
        <p className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
          {err}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {step === "token" && (
          <button type="button" className="btn" data-active="true" disabled={busy || !token.trim()} onClick={() => void checkToken()}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {t(m.continuar)}
          </button>
        )}
        {step === "chat" && startAt === "token" && (
          <button type="button" className="btn" onClick={() => setStep("token")}>
            <ArrowLeft className="size-4" aria-hidden />
            {t(m.voltar)}
          </button>
        )}
        {step === "confirm" && (
          <>
            <button type="button" className="btn" data-active="true" disabled={busy || !pick} onClick={() => void save(pick)}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
              {t(m.confirmarEnviar)}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={notMe}>
              {t(m.naoEssa)}
            </button>
          </>
        )}
        {step === "done" ? (
          <button type="button" className="btn" data-active="true" onClick={onClose}>
            {t(m.concluir)}
          </button>
        ) : (
          <button type="button" className="btn ml-auto" onClick={onClose}>
            {t(m.cancelar)}
          </button>
        )}
      </div>
    </div>
  );
}
