/**
 * Ficha de Pokémon que não é da conta aberta: mercado, chat e anúncios.
 *
 *     POST /api/pokemon/sheet             {pokemon}  ficha a partir de um Pokémon já em mãos (anúncio da vitrine)
 *     GET  /api/pokemon/public?nick=&pid= Pokémon mostrado/capturado por um jogador (chat.verPokemon -> ranking.ficha)
 *     GET  /api/pokemon/listing/:id       Pokémon de um anúncio do mercado (market.anuncio), o link do chat
 *
 * A resposta tem o mesmo formato de `GET /api/pvp/:conta/pokemon/:id` (mais `owner` e, em anúncios, `listing`).
 * Nada disso muda estado no jogo: só lê.
 */
import { TimeoutError, isDict, isInt, json, monotonic, msgs, tx, withTimeout, type Dict, type Router } from "@tavern/core";
import type { AccountConnection } from "../connection.ts";
import type { AccountManager } from "../manager.ts";
import { MarketError } from "../market.ts";
import { sheetPayload, speciesMap } from "./pvp-team-api.ts";
import { F, opt, pathInt, validateBody, validateQuery } from "./validate.ts";

const m = msgs({
  semFicha: {
    pt: "Esse anúncio não trouxe a ficha do Pokémon.",
    en: "This listing didn't include the Pokémon's sheet.",
    es: "Este anuncio no trajo la ficha del Pokémon.",
  },
  faltou: { pt: "Faltou o jogador ou o Pokémon.", en: "Missing the player or the Pokémon.", es: "Falta el jugador o el Pokémon." },
  semConta: {
    pt: "Nenhuma conta online para consultar o mercado.",
    en: "No account online to check the market.",
    es: "Ninguna cuenta en línea para consultar el mercado.",
  },
  saiu: { pt: "Esse anúncio já saiu do mercado.", en: "This listing is no longer on the market.", es: "Este anuncio ya salió del mercado." },
  semContaJogo: {
    pt: "Nenhuma conta online para consultar o jogo.",
    en: "No account online to check the game.",
    es: "Ninguna cuenta en línea para consultar el juego.",
  },
  naoRespondeu: {
    pt: "O jogo não respondeu: o Pokémon pode ter sido vendido ou liberado.",
    en: "The game didn't respond: the Pokémon may have been sold or released.",
    es: "El juego no respondió: puede que el Pokémon se haya vendido o liberado.",
  },
  item: { pt: "Esse anúncio é de item, não de Pokémon.", en: "This listing is for an item, not a Pokémon.", es: "Este anuncio es de un objeto, no de un Pokémon." },
});

export const FICHA_TTL_S = 60.0; // o mesmo Pokémon aberto várias vezes não vira várias perguntas ao jogo
export const FICHA_WAIT_S = 8.0;
export const CACHE_MAX = 200;

export const FichaIn = {
  pokemon: F.dict(),
  listing: opt(F.dict()), // preço do anúncio de onde o Pokémon veio (a vitrine já sabe)
};

interface Waiter {
  resolve(pk: Dict): void;
  done: boolean;
}

/** Pede `chat.verPokemon` por uma conta online e entrega o `ranking.ficha` que o jogo devolve. */
export class PublicFichas {
  _cache = new Map<number, [number, Dict]>();
  _waiters = new Map<number, Waiter[]>();
  /** Espera pela resposta do jogo (FICHA_WAIT_S; os testes encurtam). */
  waitS = FICHA_WAIT_S;

  handleFrame(_conn: AccountConnection | unknown, msg: Dict): void {
    if (msg.dica) return; // a "dica" é o balão da guerra de guilds, não a ficha
    const pk = msg.pokemon;
    if (!isDict(pk) || !isInt(pk.id)) return;
    const pid = pk.id;
    if (this._cache.size >= CACHE_MAX) this._cache.delete(this._cache.keys().next().value!);
    this._cache.set(pid, [monotonic(), pk]);
    const ws = this._waiters.get(pid) ?? [];
    this._waiters.delete(pid);
    for (const w of ws) {
      if (!w.done) {
        w.done = true;
        w.resolve(pk);
      }
    }
  }

  cached(pid: number): Dict | null {
    const hit = this._cache.get(pid);
    return hit && monotonic() - hit[0] < FICHA_TTL_S ? hit[1] : null;
  }

  async get(manager: AccountManager, nick: string, pid: number): Promise<Dict> {
    const pk = this.cached(pid);
    if (pk !== null) return pk;
    const conn = manager.connections().find((c: AccountConnection) => c.canSend) ?? null;
    if (conn === null) throw new MarketError(tx(m.semContaJogo));
    let w!: Waiter;
    const fut = new Promise<Dict>((resolve) => (w = { resolve, done: false }));
    const lst = this._waiters.get(pid) ?? [];
    lst.push(w);
    this._waiters.set(pid, lst);
    try {
      await conn.sendFrame({ t: "chat.verPokemon", nick, pokemonId: pid });
      return await withTimeout(fut, this.waitS);
    } catch (e) {
      if (e instanceof TimeoutError) {
        throw new MarketError(tx(m.naoRespondeu));
      }
      throw e;
    } finally {
      w.done = true;
      const cur = this._waiters.get(pid);
      if (cur) {
        const i = cur.indexOf(w);
        if (i >= 0) {
          cur.splice(i, 1);
          if (!cur.length) this._waiters.delete(pid);
        }
      }
    }
  }
}

export function registerPokemonSheetRoutes(router: Router, manager: AccountManager): void {
  const anyConn = (): AccountConnection | null => manager.connections().find((c: AccountConnection) => c.canSend) ?? null;

  const payload = async (pk: Dict, extra: Dict): Promise<Dict> =>
    ({ ...sheetPayload(pk, await speciesMap(), null, { huntsFrom: anyConn() }), ...extra });

  router.post("/api/pokemon/sheet", async (req) => {
    const body = validateBody(req, FichaIn);
    const pk: Dict = body.pokemon;
    if (!isDict(pk.stats) && !isDict(pk.ivs)) {
      return json(422, { error: tx(m.semFicha) });
    }
    const ls: Dict = body.listing || {};
    const listing = typeof ls.price === "number"
      ? { id: ls.id ?? null, price: ls.price, currency: ls.currency === "orb" ? "orb" : "gold", qty: ls.qty || 1 }
      : null;
    return payload(pk, { owner: pk.dono ?? null, ...(listing ? { listing } : {}) });
  });

  router.get("/api/pokemon/public", async (req) => {
    const q = validateQuery(req, { nick: F.str({ default: "" }), pid: F.int({ default: 0 }) });
    const nick = [...q.nick.trim()].slice(0, 24).join("");
    const pid: number = q.pid;
    if (!nick || pid <= 0) return json(400, { error: tx(m.faltou) });
    for (const c of manager.connections() as AccountConnection[]) { // é de uma das suas contas: usa a ficha completa
      const mine = ((c.estado.pokemons as unknown[]) || []).find((p) => isDict(p) && p.id === pid) as Dict | undefined;
      const myNick = String(((c.estado.eu as Dict) || {}).nick || c.acc?.nick || "");
      if (mine !== undefined && myNick.toLowerCase() === nick.toLowerCase()) {
        return { ...sheetPayload(mine, await speciesMap(), c), owner: nick };
      }
    }
    let pk: Dict;
    try {
      pk = await manager.fichas.get(manager, nick, pid);
    } catch (e) {
      if (e instanceof MarketError) return json(504, { error: e.message });
      throw e;
    }
    return payload(pk, { owner: nick });
  });

  router.get("/api/pokemon/listing/:listing_id", async (req) => {
    const listingId = pathInt(req, "listing_id");
    const conn = (manager.connections() as AccountConnection[]).find((c) => c.market.online) ?? null;
    if (conn === null) return json(503, { error: tx(m.semConta) });
    let res: Dict;
    try {
      res = await conn.market.anuncio(listingId);
    } catch (e) {
      if (e instanceof MarketError) return json(504, { error: e.message });
      throw e;
    }
    const a = res.anuncio;
    if (!isDict(a) || !(a.estado == null || a.estado === "aberto")) {
      return json(404, { error: tx(m.saiu), code: "gone" });
    }
    if (a.tipo !== "pokemon" || !isDict(a.ficha)) {
      return json(422, { error: tx(m.item), code: "item" });
    }
    const pk = { ...a.ficha, id: a.ficha.id || a.pokemonId || null, dono: a.vendedor ?? null };
    return payload(pk, { owner: a.vendedor ?? null,
      listing: { id: a.id ?? null, price: a.preco ?? null, currency: a.moeda ?? null, qty: a.qtd ?? null } });
  });
}
