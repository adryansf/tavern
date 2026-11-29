import { fmtThousands, getLang, Hub, isDict, isNum, monotonic, msgs, now, pyFloat, pyInt, pyRound, sorted, truthy, tx, type Dict } from "@tavern/core";

const m = msgs({
  shinyCaptura: {
    pt: "✨ {nick} capturou um {nome} shiny!",
    en: "✨ {nick} caught a shiny {nome}!",
    es: "✨ ¡{nick} capturó un {nome} shiny!",
  },
  shinyOvo: {
    pt: "✨ {nick} chocou um ovo e veio um {nome} shiny!",
    en: "✨ {nick} hatched an egg and got a shiny {nome}!",
    es: "✨ ¡{nick} eclosionó un huevo y salió un {nome} shiny!",
  },
  raroCaptura: {
    pt: (v: { nick: string; nome: string; mitico: boolean; shiny: boolean }) =>
      `🌟 ${v.nick} capturou o ${v.mitico ? "mítico" : "lendário"}${v.shiny ? " shiny" : ""} ${v.nome}!`,
    en: (v: { nick: string; nome: string; mitico: boolean; shiny: boolean }) =>
      `🌟 ${v.nick} caught the ${v.shiny ? "shiny " : ""}${v.mitico ? "mythical" : "legendary"} ${v.nome}!`,
    es: (v: { nick: string; nome: string; mitico: boolean; shiny: boolean }) =>
      `🌟 ¡${v.nick} capturó al ${v.mitico ? "mítico" : "legendario"}${v.shiny ? " shiny" : ""} ${v.nome}!`,
  },
  drop: {
    pt: (v: { nick: string; bike: boolean; lendario: boolean }) =>
      `🎁 ${v.nick} ganhou ${v.bike ? "uma bicicleta" : "uma casa"} ${v.lendario ? "lendário" : "mítico"}!`,
    en: (v: { nick: string; bike: boolean; lendario: boolean }) =>
      `🎁 ${v.nick} got a ${v.lendario ? "legendary" : "mythical"} ${v.bike ? "bike" : "house"}!`,
    es: (v: { nick: string; bike: boolean; lendario: boolean }) =>
      `🎁 ¡${v.nick} ganó ${v.bike ? "una bicicleta" : "una casa"} ${v.lendario ? "legendaria" : "mítica"}!`,
  },
  pkShare: { pt: "mostrou o Pokémon {nome}", en: "showed the Pokémon {nome}", es: "mostró el Pokémon {nome}" },
  dexShare: { pt: "mostrou a Pokédex de {nome}", en: "showed {nome}'s Pokédex", es: "mostró la Pokédex de {nome}" },
  anuncio: {
    pt: (v: { qtd: number; nome: string; preco: string; gemas: boolean }) =>
      `estou anunciando ${v.qtd}x ${v.nome} por ${v.preco} ${v.gemas ? "Gemas" : "Gold"}${v.qtd > 1 ? " cada" : ""}, confira meu anúncio!`,
    en: (v: { qtd: number; nome: string; preco: string; gemas: boolean }) =>
      `I'm selling ${v.qtd}x ${v.nome} for ${v.preco} ${v.gemas ? "Gems" : "Gold"}${v.qtd > 1 ? " each" : ""}, check out my listing!`,
    es: (v: { qtd: number; nome: string; preco: string; gemas: boolean }) =>
      `estoy anunciando ${v.qtd}x ${v.nome} por ${v.preco} ${v.gemas ? "Gemas" : "Oro"}${v.qtd > 1 ? " cada uno" : ""}, ¡mira mi anuncio!`,
  },
  silenciado: {
    pt: "{nick}: o chat está silenciado nesta conta.",
    en: "{nick}: chat is muted on this account.",
    es: "{nick}: el chat está silenciado en esta cuenta.",
  },
  recusou: {
    pt: "{nick}: o jogo recusou a mensagem ({code}).",
    en: "{nick}: the game rejected the message ({code}).",
    es: "{nick}: el juego rechazó el mensaje ({code}).",
  },
  canalInvalido: { pt: "Canal inválido.", en: "Invalid channel.", es: "Canal no válido." },
  vazia: { pt: "Escreva uma mensagem.", en: "Write a message.", es: "Escribe un mensaje." },
  longa: {
    pt: "Mensagem longa demais (máximo {n} caracteres).",
    en: "Message too long ({n} characters max).",
    es: "Mensaje demasiado largo (máximo {n} caracteres).",
  },
  offline: { pt: "Essa conta está offline.", en: "This account is offline.", es: "Esta cuenta está desconectada." },
  nivel: {
    pt: "A conta precisa de nível {n} para falar no chat.",
    en: "The account needs level {n} to talk in chat.",
    es: "La cuenta necesita nivel {n} para hablar en el chat.",
  },
  mutado: {
    pt: "O chat desta conta está silenciado pelo jogo.",
    en: "Chat on this account is muted by the game.",
    es: "El juego silenció el chat de esta cuenta.",
  },
  link: { pt: "Links não são permitidos no chat.", en: "Links aren't allowed in chat.", es: "No se permiten enlaces en el chat." },
  calma: {
    pt: "Calma: aguarde {s} s para enviar de novo.",
    en: "Easy: wait {s} s to send again.",
    es: "Tranquilo: espera {s} s para enviar de nuevo.",
  },
  dup: { pt: "Você acabou de enviar essa mensagem.", en: "You just sent that message.", es: "Acabas de enviar ese mensaje." },
});

export const CHANNELS: readonly string[] = ["mundo", "comercio", "duvidas"];
export const LANG = "pt";
export const BUFFER_MAX = 200; // igual ao cliente oficial
export const MIN_LEVEL = 10; // nível mínimo da conta para falar
export const MAX_LEN = 200;
export const SEND_GAP_S = 3; // uma mensagem por conta a cada 3 s
export const DUP_WINDOW_S = 30;
export const HISTORY_RETRY_S = 60;
export const SUB_QUEUE_MAX = 200;
export const _LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|gg|br|app|dev|xyz|gl|ly|me|co|tv|gg)\b|discord\.gg\/)/i;
export const _HEX = /^#[0-9a-fA-F]{3,8}$/;

export class ChatError extends Error {
  override name = "ChatError";
  code: string;
  text: string;
  status: number;
  wait: number;

  constructor(code: string, text: string, status = 400, wait = 0) {
    super(text);
    this.code = code;
    this.text = text;
    this.status = status;
    this.wait = wait;
  }
}

export function _s(value: unknown, length = 80): string {
  return Array.from(String(value ?? "")).slice(0, length).join("");
}

export function _fmt(value: unknown): string {
  const n = pyInt(value, NaN);
  // Milhar no formato do idioma: "1.000" (pt/es) ou "1,000" (en).
  return Number.isNaN(n) ? _s(value, 20) : getLang() === "en" ? fmtThousands(n) : fmtThousands(n).replace(/,/g, ".");
}

export function _summary(msg: Dict): [string, string] | null {
  if (isDict(msg.shinyCaptura)) {
    const s = msg.shinyCaptura;
    return ["shiny", tx(s.ovo ? m.shinyOvo : m.shinyCaptura, { nick: _s(s.nick, 20), nome: _s(s.nome, 40) })];
  }
  if (isDict(msg.lendarioCaptura)) {
    const s = msg.lendarioCaptura;
    return ["rare", tx(m.raroCaptura, { nick: _s(s.nick, 20), nome: _s(s.nome, 40), mitico: !!s.mitico, shiny: !!s.shiny })];
  }
  const drop = truthy(msg.dropLendario) ? msg.dropLendario : msg.dropMitico;
  if (isDict(drop)) {
    return ["rare", tx(m.drop, { nick: _s(drop.nick, 20), bike: drop.tipo === "bicicleta", lendario: truthy(msg.dropLendario) })];
  }
  if (isDict(msg.pkShare)) return ["share", tx(m.pkShare, { nome: _s(msg.pkShare.apelido || msg.pkShare.nome, 40) })];
  if (isDict(msg.dexShare)) return ["share", tx(m.dexShare, { nome: _s(msg.dexShare.nome, 40) })];
  const a = msg.anuncioChat;
  if (isDict(a) && a.id) {
    return ["ad", tx(m.anuncio, { qtd: pyInt(a.qtd || 1), nome: _s(a.nome, 60), preco: _fmt(a.preco), gemas: a.moeda === "orb" })];
  }
  return null;
}

/** O Pokémon que a mensagem cita. O painel abre a ficha com `chat.verPokemon`. */
export function _pokemonLink(m: Dict) {
  const sources: [string, string[]][] = [
    ["pkShare", ["apelido", "nome"]], ["shinyCaptura", ["nome"]], ["lendarioCaptura", ["nome"]],
  ];
  for (const [key, labelKeys] of sources) {
    const s = m[key];
    if (!isDict(s)) continue;
    const pid = pyInt(s.pokemonId || 0, 0);
    const nick = _s(s.nick, 24);
    const labelKey = labelKeys.find(k => s[k]);
    const label = labelKey ? _s(s[labelKey], 40) : "";
    if (pid > 0 && nick && label) return { nick, id: pid, label };
  }
  return null;
}

export function normalize(m: unknown, canal: string | null = null) {
  if (!isDict(m) || m.id == null || truthy(m.apagada)) return null;
  const channel: string = canal || m.canal;
  if (!CHANNELS.includes(channel) || (m.idioma || LANG) !== LANG) return null;
  const special = _summary(m);
  if (!special && !(typeof m.texto === "string" && m.texto.trim())) return null;
  const [kind, text] = special ?? ["msg", _s(m.texto, 400)];
  const a = m.anuncioChat;
  const ad = kind === "ad" ? { qtd: pyInt(a.qtd || 1), nome: _s(a.nome, 60), preco: _fmt(a.preco),
    moeda: a.moeda === "orb" ? "gemas" : "gold", id: pyInt(a.id) } : null;
  const cargo = _s(m.cargo, 20).toLowerCase().replace(/[^a-z]/g, ""); // vira classe de cor na tela: só letras
  const color = _s(m.guildTagCor, 9);
  return { id: m.id, ts: pyInt(m.ts || now() * 1000), canal: channel, de: _s(m.de, 24),
    nivel: isNum(m.nivel) || typeof m.nivel === "boolean" ? m.nivel : null,
    cargo: cargo || null, guild: _s(m.guildTag, 6) || null, guildColor: _HEX.test(color) ? color : null,
    kind, text, ad, pk: _pokemonLink(m) };
}

type ChatRow = NonNullable<ReturnType<typeof normalize>>;

interface ChatConnection {
  acc: { index: number; nick: string };
  estado: Dict;
  canSend: boolean;
  chatMuteUntil: number;
  sendFrame(frame: Dict): Promise<unknown>;
}

export class ChatHub {
  hub: Hub;
  buffers: Record<string, ChatRow[]> = Object.fromEntries(CHANNELS.map(c => [c, []]));
  _ids: Record<string, Set<unknown>> = Object.fromEntries(CHANNELS.map(c => [c, new Set()]));
  _asked = new Map<string, number>();
  _lastSent = new Map<number, number>();
  _lastText = new Map<number, [string, number]>();

  constructor(hub: Hub = new Hub()) {
    this.hub = hub;
  }

  _add(row: ChatRow): boolean {
    const ids = this._ids[row.canal];
    if (ids.has(row.id)) return false;
    const buf = this.buffers[row.canal];
    if (buf.length === BUFFER_MAX) ids.delete(buf.shift()!.id); // a mais antiga sai: libera o id também
    buf.push(row);
    ids.add(row.id);
    return true;
  }

  handleFrame(conn: ChatConnection, msg: Dict): void {
    const { t, canal } = msg;
    if (t === "chat") {
      const row = normalize(msg);
      if (row && this._add(row)) this._publish({ type: "chat", msg: row });
    } else if (t === "chat.historico") {
      if (!CHANNELS.includes(canal)) return;
      const rows = ((msg.mensagens || []) as unknown[]).map(m => normalize(m, canal)).filter(r => r !== null);
      const novas = sorted(rows, r => r.ts).filter(r => this._add(r));
      if (novas.length) {
        // o histórico chega por trás: reordena o buffer por horário
        const ordered = sorted(this.buffers[canal], r => r.ts);
        this.buffers[canal].splice(0, this.buffers[canal].length, ...ordered);
        this._publish({ type: "history", canal, msgs: ordered });
      }
    } else if (t === "chat.del") {
      this.delete(msg.id ?? null);
    } else if (t === "chat.mute") {
      conn.chatMuteUntil = pyFloat(msg.ate || 0);
      this._publish({ type: "notice", account: `acc${conn.acc.index}`, code: "muted",
        text: tx(m.silenciado, { nick: conn.acc.nick }) });
    } else if (t === "chat.aviso") {
      const code = _s(msg.chave, 60);
      this._publish({ type: "notice", account: `acc${conn.acc.index}`, code,
        text: tx(m.recusou, { nick: conn.acc.nick, code }) });
    }
  }

  delete(msgId: unknown): void {
    for (const canal of CHANNELS) {
      if (!this._ids[canal].delete(msgId)) continue;
      const buf = this.buffers[canal];
      buf.splice(0, buf.length, ...buf.filter(row => row.id !== msgId));
      this._publish({ type: "del", canal, id: msgId });
    }
  }

  messages(canal: string): ChatRow[] {
    return Object.hasOwn(this.buffers, canal) ? [...this.buffers[canal]] : [];
  }

  /** Pede o histórico dos canais que ainda estão vazios (uma conta por canal). */
  async onOnline(conn: ChatConnection): Promise<void> {
    const at = monotonic();
    for (const canal of CHANNELS) {
      if (this.buffers[canal].length || at - (this._asked.get(canal) ?? -1e9) < HISTORY_RETRY_S) continue;
      this._asked.set(canal, at);
      await conn.sendFrame({ t: "chat.historico", canal });
    }
  }

  _publish(event: Dict): void {
    this.hub.publish("chat", event);
  }

  /** Valida antes de mandar ao jogo. Devolve o texto limpo ou levanta ChatError. */
  checkSend(conn: ChatConnection, canal: string, texto: string, at: number | null = null): string {
    at ??= monotonic();
    texto = String(texto || "").trim().replace(/\s+/gu, " ");
    if (!CHANNELS.includes(canal)) throw new ChatError("channel", tx(m.canalInvalido));
    if (!texto) throw new ChatError("empty", tx(m.vazia));
    if (Array.from(texto).length > MAX_LEN) {
      throw new ChatError("long", tx(m.longa, { n: MAX_LEN }));
    }
    if (!conn.canSend) throw new ChatError("offline", tx(m.offline), 409);
    if (pyInt(conn.estado.level || 0) < MIN_LEVEL) {
      throw new ChatError("level", tx(m.nivel, { n: MIN_LEVEL }));
    }
    if (conn.chatMuteUntil > now() * 1000) throw new ChatError("muted", tx(m.mutado), 403);
    if (_LINK.test(texto)) throw new ChatError("link", tx(m.link));
    const idx = conn.acc.index;
    const gap = at - (this._lastSent.get(idx) ?? -1e9);
    if (gap < SEND_GAP_S) {
      const wait = SEND_GAP_S - gap;
      throw new ChatError("rate", tx(m.calma, { s: pyRound(wait) }), 429, wait);
    }
    const last = this._lastText.get(idx);
    if (last && last[0] === texto.toLowerCase() && at - last[1] < DUP_WINDOW_S) {
      throw new ChatError("dup", tx(m.dup), 429);
    }
    return texto;
  }

  async send(conn: ChatConnection, canal: string, texto: string): Promise<void> {
    texto = this.checkSend(conn, canal, texto);
    const at = monotonic();
    this._lastSent.set(conn.acc.index, at);
    this._lastText.set(conn.acc.index, [texto.toLowerCase(), at]);
    await conn.sendFrame({ t: "chat.send", canal, idioma: LANG, texto });
  }
}

export function frameJson(frame: Dict): string {
  return JSON.stringify(frame);
}
