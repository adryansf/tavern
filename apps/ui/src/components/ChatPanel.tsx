import { ArrowDown, Coins, Globe, HelpCircle, Loader2, PictureInPicture2, Send, X } from "lucide-react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import {
  CHANNELS,
  ChatSendError,
  dismissNotice,
  sendChat,
  setMyNicks,
  setWatching,
  useChat,
  type ChannelId,
  type ChatMsg,
} from "@/lib/chat";
import { msgs, useLocale, useT } from "@/lib/i18n";
import { useSheet } from "@/lib/sheet";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";

const MIN_LEVEL = 10; // igual ao jogo: abaixo disso a conta não fala no chat
const MAX_LEN = 200;
const GAP_MS = 3000; // espelha a trava do servidor (uma mensagem por conta a cada 3 s)
const KEY_ACCOUNT = "chat.account";
const KEY_CHANNEL = "chat.channel";

const L = msgs({
  verFicha: { pt: "Ver a ficha do Pokémon", en: "View Pokémon sheet", es: "Ver la ficha del Pokémon" },
  verFichaAd: { pt: "Ver a ficha do Pokémon anunciado", en: "View the listed Pokémon's sheet", es: "Ver la ficha del Pokémon anunciado" },
  anuncio: {
    pt: (v: { qtd: number; nome: ReactNode; preco: ReactNode; cada: boolean }) => <>estou anunciando {v.qtd}x {v.nome} por{" "}{v.preco}{v.cada ? " cada" : ""}, confira meu anúncio!</>,
    en: (v: { qtd: number; nome: ReactNode; preco: ReactNode; cada: boolean }) => <>I'm listing {v.qtd}x {v.nome} for{" "}{v.preco}{v.cada ? " each" : ""}, check out my listing!</>,
    es: (v: { qtd: number; nome: ReactNode; preco: ReactNode; cada: boolean }) => <>estoy anunciando {v.qtd}x {v.nome} por{" "}{v.preco}{v.cada ? " cada uno" : ""}, ¡mira mi anuncio!</>,
  },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  semConta: { pt: "Nenhuma conta online com nível 10 ou mais", en: "No online account at level 10 or higher", es: "Ninguna cuenta en línea con nivel 10 o más" },
  aguardando: { pt: "Aguardando contas…", en: "Waiting for accounts…", es: "Esperando cuentas…" },
  falarNo: { pt: "Falar no {canal}…", en: "Message {canal}…", es: "Hablar en {canal}…" },
  chatJogo: { pt: "Chat do jogo", en: "Game chat", es: "Chat del juego" },
  chat: { pt: "Chat", en: "Chat", es: "Chat" },
  destacar: { pt: "Destacar o chat", en: "Pop out chat", es: "Desacoplar el chat" },
  fecharChat: { pt: "Fechar o chat", en: "Close chat", es: "Cerrar el chat" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  canais: { pt: "Canais", en: "Channels", es: "Canales" },
  novasMsgs: { pt: "{n} mensagens novas", en: "{n} new messages", es: "{n} mensajes nuevos" },
  dispensar: { pt: "Dispensar aviso", en: "Dismiss notice", es: "Descartar aviso" },
  msgsCanal: { pt: "Mensagens do canal {canal}", en: "{canal} channel messages", es: "Mensajes del canal {canal}" },
  vazio: {
    pt: "Nenhuma mensagem ainda neste canal. Assim que alguém falar, aparece aqui.",
    en: "No messages in this channel yet. As soon as someone talks, it shows up here.",
    es: "Aún no hay mensajes en este canal. En cuanto alguien hable, aparecerá aquí.",
  },
  conectando: { pt: "Conectando ao chat…", en: "Connecting to chat…", es: "Conectando al chat…" },
  novas: {
    pt: (v: { n: number }) => `${v.n} ${v.n === 1 ? "nova" : "novas"}`,
    en: (v: { n: number }) => `${v.n} new`,
    es: (v: { n: number }) => `${v.n} ${v.n === 1 ? "nuevo" : "nuevos"}`,
  },
  reconectando: { pt: "Reconectando ao chat…", en: "Reconnecting to chat…", es: "Reconectando al chat…" },
  enviarMsg: { pt: "Enviar mensagem", en: "Send message", es: "Enviar mensaje" },
  falarComo: { pt: "Falar como", en: "Speak as", es: "Hablar como" },
  nv: { pt: "nv", en: "lv", es: "nv" },
  mensagem: { pt: "Mensagem", en: "Message", es: "Mensaje" },
  aguarde: { pt: "Aguarde {n} segundos", en: "Wait {n} seconds", es: "Espera {n} segundos" },
  enviar: { pt: "Enviar", en: "Send", es: "Enviar" },
});

const ICONS: Record<ChannelId, typeof Globe> = { mundo: Globe, comercio: Coins, duvidas: HelpCircle };

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* sem armazenamento: não lembra, mas funciona */
  }
};

const clock = (ts: number, loc: string) => new Date(ts).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });

/** Cargos que o jogo pinta (a classe do CSS tem o mesmo nome). Qualquer outro valor fica sem cor especial. */
const ROLES = new Set(["vip", "tutor", "moderador", "helper", "streamer", "admin", "anuncio", "compartilhar", "shiny"]);
/** Como no jogo, só admin, moderador e helper podem mandar link clicável. */
const LINKERS = new Set(["admin", "moderador", "helper"]);
const RE_MENTION = /(^|[^a-zA-Z0-9_@])@([a-zA-Z0-9_]{3,16})(?![a-zA-Z0-9_])/g;
const RE_URL = /^(?:https?:\/\/\S+|www\.\S+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|gg|br|app|dev)(?:\/\S*)?)$/i;

/** Texto da fala: `@menções` coloridas (douradas se for uma das suas contas) e links só para quem o jogo deixa. */
function renderBody(text: string, mine: string[], linkable: boolean): { nodes: ReactNode[]; toMe: boolean } {
  let toMe = false;
  const nodes: ReactNode[] = [];
  text.split(/(\s+)/).forEach((tok, i) => {
    if (linkable) {
      const core = tok.replace(/[.,;:!?)]+$/, "");
      if (core && RE_URL.test(core)) {
        const href = /^https?:\/\//i.test(core) ? core : `https://${core}`;
        nodes.push(
          <a key={i} className="cm-link" href={href} target="_blank" rel="noopener noreferrer nofollow">
            {core}
          </a>,
          tok.slice(core.length),
        );
        return;
      }
    }
    let last = 0;
    let found = false;
    for (const x of tok.matchAll(RE_MENTION)) {
      found = true;
      const start = x.index! + x[1].length;
      const eu = mine.includes(x[2].toLowerCase());
      toMe ||= eu;
      nodes.push(tok.slice(last, start), <span key={`${i}-${start}`} className={`cm-menc${eu ? " eu" : ""}`}>@{x[2]}</span>);
      last = start + x[2].length + 1;
    }
    nodes.push(found ? tok.slice(last) : tok);
  });
  return { nodes, toMe };
}

/** Texto com o nome do Pokémon virando botão que abre a ficha. */
function withPokemonLink(text: string, pk: NonNullable<ChatMsg["pk"]>, open: (el: Element) => void, title: string): ReactNode {
  const at = text.indexOf(pk.label);
  const btn = (
    <button type="button" className="cm-pk text-fg" title={title} onClick={(e) => open(e.currentTarget)}>
      {pk.label}
    </button>
  );
  if (at < 0) return <>{text} ({btn})</>;
  return <>{text.slice(0, at)}{btn}{text.slice(at + pk.label.length)}</>;
}

const Row = memo(function Row({ m, mine }: { m: ChatMsg; mine: string[] }) {
  const t = useT();
  const loc = useLocale();
  const openSheet = useSheet();
  const role = m.cargo && ROLES.has(m.cargo) ? m.cargo : "";
  const kindCls = m.kind === "ad" ? "ad" : m.kind === "rare" ? "rare" : m.kind === "shiny" && !role ? "shiny" : "";
  const ad = m.ad;
  const parsed = m.kind === "msg" || m.kind === "share" ? renderBody(m.text, mine, !!m.cargo && LINKERS.has(m.cargo)) : null;
  const pk = m.pk;
  const openPk = (el: Element) => pk && openSheet({ kind: "public", nick: pk.nick, id: pk.id }, el);
  const isAd = m.kind === "ad";
  const isRare = m.kind === "rare";
  const isShiny = m.kind === "shiny";
  const isToMe = Boolean(parsed?.toMe);
  return (
    <li
      style={{ "--cm-fala": "rgb(var(--mute))", "--cm-hora": "rgb(var(--mute))" } as CSSProperties}
      className={`cm selectable ${role} ${kindCls} !font-normal leading-relaxed rounded-r-md border-l-2 py-1 pl-2.5 pr-1.5 ${
        isToMe ? "border-brand bg-brand/10" : isAd ? "border-transparent" : "border-line/60"
      }`}
    >
      <span className="cm-t !font-normal text-[11px] !opacity-75">{clock(m.ts, loc)}</span>
      {isAd && <span aria-hidden>📢 </span>}
      {!isRare && (
        <>
          {m.guild && (
            <span className="cm-guild" style={m.guildColor ? ({ "--gt": m.guildColor } as CSSProperties) : undefined}>
              {m.guild}
            </span>
          )}
          <span className={`cm-de !font-semibold ${!role && !isAd ? "text-brand" : ""}`}>{m.de}</span>
          {m.nivel != null && <span className="cm-nv !font-normal text-[11px]"> [{m.nivel}]</span>}
          <span className="text-mute">: </span>
        </>
      )}
      <span className={`cm-tx !font-normal ${!isAd && !isRare && !isShiny ? "!text-mute ![text-shadow:none]" : ""}`}>
        {ad ? (
          <button type="button" className="cm-pk cm-pk-ad" title={t(L.verFichaAd)} onClick={(e) => openSheet({ kind: "listing", id: ad.id }, e.currentTarget)}>
            {t(L.anuncio, {
              qtd: ad.qtd,
              nome: <span className="cm-ad-nome">{ad.nome}</span>,
              preco: (
                <span className={`cm-ad-preco ${ad.moeda}`}>
                  {ad.preco} {ad.moeda === "gemas" ? t(L.gemas) : t(L.gold)}
                </span>
              ),
              cada: ad.qtd > 1,
            })}
          </button>
        ) : pk ? (
          withPokemonLink(m.text, pk, openPk, t(L.verFicha))
        ) : (
          (parsed?.nodes ?? m.text)
        )}
      </span>
    </li>
  );
});

export function ChatPanel({ active = true, onClose, onPopout, popoutLabel }: { active?: boolean; onClose?: () => void; onPopout?: () => void; popoutLabel?: string }) {
  const t = useT();
  const chat = useChat();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const [canal, setCanal] = useState<ChannelId>(() => (CHANNELS.some((c) => c.id === read(KEY_CHANNEL)) ? (read(KEY_CHANNEL) as ChannelId) : "mundo"));
  const [chosen, setChosen] = useState<string | null>(() => read(KEY_ACCOUNT));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // Quem pode falar: online e com o nível mínimo. O padrão é a de maior nível.
  const speakers = useMemo(
    () =>
      ids
        .map((id) => accounts[id])
        .filter((a) => a && a.status === "online" && (a.level ?? 0) >= MIN_LEVEL)
        .sort((a, b) => (b.level ?? 0) - (a.level ?? 0)),
    [ids, accounts],
  );
  const account = speakers.find((a) => a.id === chosen) ?? speakers[0];

  useEffect(() => {
    setMyNicks(ids.map((i) => accounts[i]?.nick).filter(Boolean) as string[]);
  }, [ids, accounts]);

  // Enquanto o chat está à vista, o canal aberto não acumula "não lidas".
  useEffect(() => {
    setWatching(active ? canal : null);
    return () => setWatching(null);
  }, [active, canal]);

  const list = chat.messages[canal];
  const mineLower = useMemo(() => chat.mine.map((n) => n.toLowerCase()), [chat.mine]);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [pending, setPending] = useState(0);
  const lastLen = useRef(0);

  const toBottom = useCallback((smooth = false) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "instant" });
    stick.current = true;
    setPending(0);
  }, []);

  useLayoutEffect(() => {
    const grew = list.length - lastLen.current;
    lastLen.current = list.length;
    if (stick.current) toBottom();
    else if (grew > 0) setPending((p) => p + grew);
  }, [list, toBottom]);

  // Trocar de canal ou abrir a bandeja leva ao fim.
  useLayoutEffect(() => {
    lastLen.current = list.length;
    if (active) toBottom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canal, active]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    if (stick.current) setPending(0);
  };

  useEffect(() => {
    if (until <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [until]);
  const wait = Math.max(0, Math.ceil((until - now) / 1000));

  const pick = (c: ChannelId) => {
    setCanal(c);
    write(KEY_CHANNEL, c);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || !account || busy || wait > 0) return;
    setBusy(true);
    setError("");
    try {
      await sendChat(account.id, canal, body);
      setText("");
      setUntil(Date.now() + GAP_MS);
      setNow(Date.now());
      toBottom(true);
    } catch (err) {
      const e2 = err as ChatSendError;
      setError(e2.message);
      if (e2.code === "rate" && e2.wait) {
        setUntil(Date.now() + e2.wait * 1000);
        setNow(Date.now());
      }
    } finally {
      setBusy(false);
    }
  };

  const total = (c: ChannelId) => chat.unread[c];
  const channelLabel = (c: ChannelId) => {
    const ch = CHANNELS.find((x) => x.id === c);
    return ch ? t(ch.label) : c;
  };
  const placeholder = !account
    ? speakers.length === 0 && ids.length > 0
      ? t(L.semConta)
      : t(L.aguardando)
    : t(L.falarNo, { canal: channelLabel(canal) });

  return (
    <section aria-label={t(L.chatJogo)} className="flex h-full min-h-0 flex-col">
      {(onPopout || onClose) && (
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-line pl-4 pr-2 sm:h-16">
        <h2 className="min-w-0 flex-1 truncate text-base font-bold sm:text-lg">{t(L.chat)}</h2>
        {onPopout && (
          <button
            type="button"
            onClick={onPopout}
            className="grid size-9 place-items-center rounded-full text-mute transition-colors hover:bg-raised hover:text-fg"
            aria-label={popoutLabel ?? t(L.destacar)}
            title={popoutLabel ?? t(L.destacar)}
          >
            <PictureInPicture2 className="size-4" aria-hidden />
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 place-items-center rounded-full text-mute transition-colors hover:bg-raised hover:text-fg"
            aria-label={t(L.fecharChat)}
            title={t(L.fechar)}
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </header>
      )}

      <div className="shrink-0 border-b border-line px-3 py-2">
        <div role="tablist" aria-label={t(L.canais)} className="flex gap-1 rounded-full bg-tile p-1">
          {CHANNELS.map((c) => {
            const Icon = ICONS[c.id];
            const u = total(c.id);
            const on = canal === c.id;
            return (
              <button
                key={c.id}
                role="tab"
                aria-selected={on}
                onClick={() => pick(c.id)}
                className={`relative flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                  on ? "bg-raised text-fg" : "text-mute hover:text-fg"
                }`}
              >
                <Icon className={`size-3.5 shrink-0 ${on ? "text-brand" : ""}`} aria-hidden />
                <span className="truncate">{t(c.label)}</span>
                {!on && u.n > 0 && (
                  <span
                    className={`tnum min-w-4 shrink-0 rounded-full px-1 text-center text-[10px] font-bold leading-4 ${
                      u.mention ? "bg-danger text-void" : "bg-brand text-void"
                    }`}
                    aria-label={t(L.novasMsgs, { n: u.n })}
                  >
                    {u.n > 99 ? "99+" : u.n}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {chat.notice && (
        <div role="status" className="mx-3 my-2 flex shrink-0 items-start gap-2 rounded-lg bg-danger/10 px-3 py-2 text-xs text-fg">
          <span className="min-w-0 flex-1">{chat.notice.text}</span>
          <button type="button" onClick={dismissNotice} aria-label={t(L.dispensar)} className="shrink-0 text-mute hover:text-fg">
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        <div ref={scroller} onScroll={onScroll} className="selectable h-full overflow-y-auto overscroll-contain bg-void/60 py-2.5 pl-3 pr-2.5" tabIndex={0} aria-label={t(L.msgsCanal, { canal: channelLabel(canal) })}>
          {list.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-mute">
              {chat.link === "open" ? t(L.vazio) : t(L.conectando)}
            </p>
          ) : (
            <ul className="space-y-1" aria-live="off">
              {list.map((m) => (
                <Row key={m.id} m={m} mine={mineLower} />
              ))}
            </ul>
          )}
        </div>
        {pending > 0 && (
          <button
            type="button"
            onClick={() => toBottom(true)}
            className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-xs font-semibold text-void shadow-lg transition-colors hover:bg-brand-hi"
          >
            <ArrowDown className="size-3.5" aria-hidden /> {t(L.novas, { n: pending })}
          </button>
        )}
        {chat.link === "closed" && (
          <div className="absolute inset-x-3 top-2 flex items-center gap-2 rounded-lg bg-tile/95 px-3 py-2 text-xs text-mute">
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> {t(L.reconectando)}
          </div>
        )}
      </div>

      <form onSubmit={submit} className="shrink-0 space-y-2 border-t border-line px-3 pb-2 pt-3" aria-label={t(L.enviarMsg)}>
        <div className="flex items-center gap-2">
          <label htmlFor="chat-account" className="shrink-0 text-xs font-medium text-mute">
            {t(L.falarComo)}
          </label>
          <select
            id="chat-account"
            className="field !h-8 min-w-0 flex-1 rounded-full !px-3 text-xs"
            value={account?.id ?? ""}
            disabled={speakers.length === 0}
            onChange={(e) => {
              setChosen(e.target.value);
              write(KEY_ACCOUNT, e.target.value);
            }}
          >
            {speakers.length === 0 && <option value="">—</option>}
            {speakers.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nick} · {t(L.nv)} {a.level}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <input
            className="field min-w-0 flex-1 rounded-full !px-4 !text-[16px] sm:!text-sm"
            value={text}
            maxLength={MAX_LEN}
            onChange={(e) => setText(e.target.value)}
            placeholder={placeholder}
            disabled={!account}
            autoComplete="off"
            enterKeyHint="send"
            aria-label={t(L.mensagem)}
          />
          <button type="submit" className="btn size-9 shrink-0 !p-0 sm:size-10" data-active={!!text.trim() && !!account && wait === 0} disabled={!account || !text.trim() || busy || wait > 0} aria-label={wait > 0 ? t(L.aguarde, { n: wait }) : t(L.enviar)}>
            {busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : wait > 0 ? <span className="tnum w-4 text-center">{wait}</span> : <Send className="size-4" aria-hidden />}
          </button>
        </div>
        <div className="flex min-h-4 items-center justify-between gap-2 px-1 text-[11px]">
          <span role="alert" className="min-w-0 truncate text-danger">
            {error}
          </span>
          <span className={`tnum shrink-0 ${text.length > MAX_LEN - 20 ? "text-warning" : "text-mute/70"}`}>
            {text.length}/{MAX_LEN}
          </span>
        </div>
      </form>
    </section>
  );
}
