/**
 * Módulo de hunt/combate, baseado exclusivamente em spec do protocolo.
 *
 * IMPORTANTE (leia antes de estender): a spec não documenta nenhum frame
 * Cliente → Servidor de "atacar". O combate contra o selvagem é narrado pelo
 * servidor via envelopes `batalha` (eventos `ataque` e `morte`) — é um idle
 * game, o cliente não decide o golpe nem quando atacar. Os únicos comandos
 * Cliente → Servidor confirmados neste doc são `hunt.select` e `centro.ir`.
 * `centro.curar` (botão da Enfermeira Joy) vem do cliente oficial: chegar ao Centro não cura a equipe.
 */
import {
  createLogger,
  fmtThousands,
  isDict,
  isInt,
  monotonic,
  now,
  pyInt,
  pyRound,
  type Dict,
  type FrameSink,
} from "@tavern/core";

const log = createLogger("hunt");
export const LIVE_EVENTS_MAX = 40;
export const LIVE_SLOT_TTL_S = 35.0;
export const ESCAPE_ROPE_ID = 70010;

/**
 * Sessão de hunt corrente.
 *
 * Reinicia SOMENTE quando o servidor confirma `batalha.ev[].k == "hunt"`
 * (spec: "Duração da Hunt no Dashboard") — reconexão, `estado.huntSlug`
 * parcial ou `campo.init` isolados não reiniciam a duração.
 */
export class HuntSession {
  slug: string | null;
  nome: string | null;
  startedAt: number;
  kills = 0;
  xpGanho = 0;
  goldGanho = 0;

  constructor(slug: string | null, nome: string | null = null) {
    this.slug = slug;
    this.nome = nome;
    this.startedAt = monotonic();
  }

  get elapsedH(): number {
    return Math.max((monotonic() - this.startedAt) / 3600, 1e-9);
  }

  get xpPorHora(): number {
    return this.xpGanho / this.elapsedH;
  }

  get goldPorHora(): number {
    return this.goldGanho / this.elapsedH;
  }
}

/**
 * Um HuntManager por conta.
 *
 * `estado` é o dict compartilhado da AccountConnection (mutado in-place).
 * `huntsCatalog` é a lista `welcome.hunts`.
 */
export class HuntManager {
  accountName: string;
  estado: Dict;
  huntsCatalog: Dict[];
  session: HuntSession | null = null;
  _wildHp: Record<number, number> = {}; // slot -> hpAlvo mais recente do selvagem
  liveSlots: Record<number, Dict> = {}; // slot -> estado em tempo real para o Modo Live
  liveEvents: Dict[] = [];
  liveSeq = 0;
  campoMap: string | null = null; // último mapa de campo.init (ex.: "centro", "hunt", "casa")
  _ws: FrameSink | null = null; // setado por bind() a cada nova sessão de WebSocket
  onKill: ((xp: number, gold: number) => void) | null = null; // callback(xp, gold) opcional, chamado a cada kill

  constructor(accountName: string, estado: Dict, huntsCatalog: Dict[]) {
    this.accountName = accountName;
    this.estado = estado;
    this.huntsCatalog = huntsCatalog;
  }

  /** Associa a conexão WebSocket ativa (chamar a cada reconexão). */
  bind(ws: FrameSink): void {
    this._ws = ws;
  }

  // ------------------------------------------------------------ comandos
  /** Cliente → Servidor: hunt.select (confirmado por captura real). */
  async selectHunt(slug: string): Promise<void> {
    if (this._ws === null) {
      throw new Error("HuntManager.bind(ws) não foi chamado");
    }
    await this._ws.send(JSON.stringify({ t: "hunt.select", slug }));
    log.info(`[${this.accountName}] hunt.select slug=${slug} enviado`);
  }

  /** Cliente → Servidor: outland.tier (seletor de nível no mapa de Outland). */
  async selectOutlandTier(tier: number): Promise<void> {
    if (this._ws === null) {
      throw new Error("HuntManager.bind(ws) não foi chamado");
    }
    await this._ws.send(JSON.stringify({ t: "outland.tier", tier: pyInt(tier) }));
    log.info(`[${this.accountName}] outland.tier tier=${tier} enviado`);
  }

  /** Cliente → Servidor: centro.ir (confirmado por captura real). */
  async goToCenter(): Promise<void> {
    if (this._ws === null) {
      throw new Error("HuntManager.bind(ws) não foi chamado");
    }
    await this._ws.send(JSON.stringify({ t: "centro.ir" }));
    log.info(`[${this.accountName}] centro.ir enviado`);
  }

  /**
   * Cliente → Servidor: centro.curar — a Enfermeira Joy cura a equipe toda (botão "Curar" do cliente oficial,
   * só aparece na praça do Centro). Responde com o evento `curado`, ou `joy` com fala `jaCurado` se já estava curada.
   */
  async healAtCenter(): Promise<void> {
    if (this._ws === null) {
      throw new Error("HuntManager.bind(ws) não foi chamado");
    }
    await this._ws.send(JSON.stringify({ t: "centro.curar" }));
    log.info(`[${this.accountName}] centro.curar enviado`);
  }

  /** Cliente → Servidor: centro.desistir (sai imediatamente do combate para o Centro Pokémon). */
  async forfeitCombat(): Promise<void> {
    if (this._ws === null) {
      throw new Error("HuntManager.bind(ws) não foi chamado");
    }
    await this._ws.send(JSON.stringify({ t: "centro.desistir" }));
    log.info(`[${this.accountName}] centro.desistir enviado`);
  }

  /** Cliente → Servidor: item.use Escape Rope (70010) — volta ao Centro imediatamente sem perder XP. */
  async useEscapeRope(): Promise<void> {
    if (this._ws === null) {
      throw new Error("HuntManager.bind(ws) não foi chamado");
    }
    await this._ws.send(JSON.stringify({ t: "item.use", itemId: ESCAPE_ROPE_ID }));
    log.info(`[${this.accountName}] item.use Escape Rope (${ESCAPE_ROPE_ID}) enviado`);
  }

  // --------------------------------------------------------- bootstrap
  /** No primeiro welcome, usa estado.huntSlug como referência inicial (spec: "Duração da Hunt no Dashboard"). */
  onWelcome(): void {
    this.session = new HuntSession(this.estado.huntSlug ?? null);
    this._wildHp = {};
  }

  // ------------------------------------------------------------ frames
  /** Chamar para cada frame recebido com `t` relevante a hunt/combate. */
  handleFrame(msg: Dict): void {
    const t = msg.t;
    if (t === "estado") {
      this._mergeEstadoPatch(msg.estado ?? {});
    } else if (t === "batalha") {
      for (const ev of msg.ev ?? []) {
        this._handleBattleEvent(ev);
      }
    } else if (t === "campo.init") {
      log.info(`[${this.accountName}] campo.init mapa=${msg.mapa} slug=${msg.slug}`);
      this._handleCampoInit(msg);
    }
  }

  _currentHuntSpecies(): Dict[] {
    const slug = this.session ? this.session.slug : this.estado.huntSlug;
    if (!slug) return [];
    const h = this.huntsCatalog.find((x) => isDict(x) && x.slug === slug);
    if (!h) return [];
    const especies = h.especies ?? [];
    return Array.isArray(especies) ? especies.filter((e: unknown) => isDict(e) && Boolean(e.pokeId)) : [];
  }

  /** Se o servidor mandar lista inicial de selvagens em campo.init, pré-popula os slots do Modo Live. */
  _handleCampoInit(msg: Dict): void {
    const mapa = msg.mapa;
    if (typeof mapa === "string" && mapa) {
      this.campoMap = mapa;
      if (mapa === "centro") {
        this.estado.noCentro = true;
        this.liveSlots = {};
        return;
      }
      if (mapa === "hunt") {
        this.estado.noCentro = false;
      }
    }
    const tNow = monotonic();
    for (const key of ["selvagens", "spawns", "mobs", "slots"]) {
      const items = msg[key];
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (!isDict(item)) continue;
        const slot = item.slot;
        if (slot === null || slot === undefined) continue;
        let ls = this.liveSlots[slot];
        if (!ls) {
          ls = { slot, state: "fighting", _t: tNow };
          this.liveSlots[slot] = ls;
        }
        ls._t = tNow;
        for (const [srcK, dstK] of [
          ["nome", "name"],
          ["name", "name"],
          ["pokeId", "pokeId"],
          ["speciesId", "pokeId"],
          ["looktype", "looktype"],
          ["level", "level"],
          ["hp", "hp"],
          ["maxHp", "maxHp"],
        ] as const) {
          if (item[srcK] !== null && item[srcK] !== undefined) {
            ls[dstK] = item[srcK];
          }
        }
        if (item.shiny !== null && item.shiny !== undefined) {
          ls.shiny = Boolean(item.shiny);
        }
        ls.inferred = false;
      }
    }
  }

  /**
   * Merge parcial de `estado`; `pkMud` é tratado à parte (merge por id, nunca substitui a lista inteira
   * de pokemons) e `pkFora` remove da lista local os Pokémon que o servidor parou de reportar (venda em massa
   * do Depot — spec do protocolo §17.4).
   */
  _mergeEstadoPatch(rawPatch: Dict): void {
    const patch: Dict = { ...rawPatch }; // não mutar o frame original
    const pkMud = patch.pkMud;
    delete patch.pkMud;
    const pkFora = patch.pkFora;
    delete patch.pkFora;
    Object.assign(this.estado, patch);
    if (Array.isArray(pkMud) && pkMud.length > 0) {
      this._applyPkMud(pkMud);
    }
    if (Array.isArray(pkFora) && pkFora.length > 0) {
      this._applyPkFora(pkFora);
    }
  }

  _applyPkMud(patches: Dict[]): void {
    if (!Array.isArray(this.estado.pokemons)) {
      this.estado.pokemons = [];
    }
    const pokemons: Dict[] = this.estado.pokemons;
    const byId = new Map<unknown, Dict>();
    for (const p of pokemons) {
      if (isDict(p)) byId.set(p.id, p);
    }
    for (const patch of patches) {
      const pid = patch.id;
      const existing = byId.get(pid);
      if (existing !== undefined) {
        Object.assign(existing, patch); // mescla campo a campo; ausentes mantêm valor anterior
      } else {
        const copy = { ...patch };
        pokemons.push(copy);
        byId.set(pid, copy);
      }
    }
  }

  _applyPkFora(ids: unknown[]): void {
    const outIds = new Set<number>();
    for (const i of ids) {
      if (isInt(i)) outIds.add(i);
    }
    const pokemons = this.estado.pokemons;
    if (outIds.size === 0 || !Array.isArray(pokemons)) return;
    const before = pokemons.length;
    const kept = pokemons.filter((p: unknown) => !(isDict(p) && outIds.has(p.id)));
    pokemons.length = 0;
    pokemons.push(...kept);
    const removed = before - pokemons.length;
    if (removed > 0) {
      log.info(
        `[${this.accountName}] pkFora: ${removed} pokémon removidos da lista local (${outIds.size} ids recebidos)`,
      );
    }
  }

  _pushLiveEvent(kind: string, data: Dict = {}): void {
    this.liveSeq += 1;
    this.liveEvents.unshift({ id: this.liveSeq, ts: Math.trunc(now() * 1000), kind, ...data });
    if (this.liveEvents.length > LIVE_EVENTS_MAX) {
      this.liveEvents.length = LIVE_EVENTS_MAX;
    }
  }

  _pruneLiveSlots(): void {
    const tNow = monotonic();
    for (const key of Object.keys(this.liveSlots)) {
      const slot = Number(key);
      const v = this.liveSlots[slot];
      if (v && tNow - (v._t ?? 0) > LIVE_SLOT_TTL_S) {
        delete this.liveSlots[slot];
      }
    }
  }

  _handleBattleEvent(ev: Dict): void {
    this._pruneLiveSlots();
    const tNow = monotonic();
    const k = ev.k;
    if (k === "hunt") {
      // Única confirmação que reinicia a duração/sessão (spec).
      this.estado.noCentro = false;
      this.campoMap = "hunt";
      this.session = new HuntSession(ev.slug ?? null, ev.nome ?? null);
      this._wildHp = {};
      this.liveSlots = {};
      this._pushLiveEvent("hunt", { slug: ev.slug ?? null, name: ev.nome ?? ev.slug ?? null });
      log.info(`[${this.accountName}] Hunt confirmada: ${ev.nome} (${ev.slug})`);
    } else if (k === "ataque") {
      const slot = ev.slot;
      const hpAlvo = ev.hpAlvo;
      if (slot !== null && slot !== undefined && hpAlvo !== null && hpAlvo !== undefined) {
        this._wildHp[slot] = hpAlvo;
      }
      if (slot !== null && slot !== undefined) {
        let s = this.liveSlots[slot];
        if (!s) {
          s = { slot, state: "fighting", _t: tNow };
          this.liveSlots[slot] = s;
        }
        if (
          (s.state === "caught" || s.state === "escaped" || s.state === "corpse") &&
          (hpAlvo || 0) > 0
        ) {
          for (const key of Object.keys(s)) delete s[key];
          s.slot = slot;
          s.state = "fighting";
        }
        s._t = tNow;
        s.state = "fighting";
        let gotIdentity = false;
        for (const [srcK, dstK] of [
          ["alvo", "name"],
          ["nome", "name"],
          ["pokeId", "pokeId"],
          ["speciesId", "pokeId"],
          ["looktype", "looktype"],
          ["level", "level"],
        ] as const) {
          if (ev[srcK] !== null && ev[srcK] !== undefined) {
            s[dstK] = ev[srcK];
            if (dstK === "name" || dstK === "pokeId") {
              gotIdentity = true;
            }
          }
        }
        if (gotIdentity) {
          s.inferred = false;
        } else if (!s.name && !s.pokeId) {
          // O protocolo do jogo só manda `nome` no evento `morte`/`bola`; durante o combate (`ataque`),
          // inferimos a espécie a partir da hunt atual (certeza absoluta quando a hunt tem 1 espécie).
          const species = this._currentHuntSpecies();
          if (species.length > 0) {
            let best = species[0]!;
            for (const sp of species) {
              if ((sp.pontos || 0) > (best.pontos || 0)) best = sp;
            }
            s.pokeId = pyInt(best.pokeId);
            if (best.nome) s.name = best.nome;
            s.inferred = species.length > 1;
          }
        }
        if (ev.shiny !== null && ev.shiny !== undefined) {
          s.shiny = Boolean(ev.shiny);
        }
        if (hpAlvo !== null && hpAlvo !== undefined) {
          s.hp = hpAlvo;
          s.maxHp = Math.max(pyInt(ev.hpMaxAlvo || 0), pyInt(s.maxHp || 0), pyInt(hpAlvo));
        }
        const move = ev.golpe || ev.ataque;
        const dmg = ev.dano;
        if (move) s.lastMove = move;
        if (dmg !== null && dmg !== undefined) s.lastDamage = dmg;
        this._pushLiveEvent("attack", {
          slot,
          name: s.name ?? null,
          move: move ?? null,
          damage: dmg ?? null,
          hp: hpAlvo ?? null,
        });
      }
    } else if (k === "morte" && ev.quem === "selvagem") {
      this._onWildDeath(ev);
    } else if (k === "bola") {
      const slot = ev.slot;
      const caught = Boolean(ev.sucesso);
      const shiny = Boolean(ev.shiny);
      const chance = pyRound((ev.chance || 0) * 100, 1);
      const ballId = ev.ballId ?? null;
      const s = slot !== null && slot !== undefined ? this.liveSlots[slot] ?? null : null;
      if (s !== null) {
        s._t = tNow;
        s.state = caught ? "caught" : "escaped";
        s.shiny = Boolean(s.shiny || shiny);
        s.ballId = ballId;
        s.chance = chance;
        if (ev.nome) {
          s.name = ev.nome;
          s.inferred = false;
        }
      }
      this._pushLiveEvent("ball", {
        slot: slot ?? null,
        name: ev.nome || s?.name || null,
        ballId,
        caught,
        shiny,
        chance,
      });
    } else if (k === "fugiu") {
      const slot = ev.slot;
      if (slot !== null && slot !== undefined && this.liveSlots[slot]) {
        this.liveSlots[slot].state = "escaped";
        this.liveSlots[slot]._t = tNow;
      }
      this._pushLiveEvent("flee", {
        slot: slot ?? null,
        name: ev.nome ?? null,
        level: ev.level ?? null,
        shiny: Boolean(ev.shiny),
      });
    } else if (k === "compra") {
      this._pushLiveEvent("buy", {
        name: ev.nome ?? null,
        qty: ev.qtd ?? null,
        cost: ev.gasto ?? null,
      });
    } else if (k === "outlandTier") {
      log.info(`[${this.accountName}] Outland trocado: ${ev.nome}`);
    } else if (k === "centro") {
      this.estado.noCentro = true;
      this.campoMap = "centro";
      this.liveSlots = {};
      const motivo = ev.motivo ?? null;
      this._pushLiveEvent("center", { name: this.accountName, reason: motivo, manual: motivo === null });
      log.info(`[${this.accountName}] centro.ir confirmado (motivo=${motivo})`);
    } else if (k === "curado") {
      this._pushLiveEvent("healed", { name: this.accountName });
      log.info(`[${this.accountName}] equipe curada no Centro`);
    } else if (k === "joy" && ev.fala === "jaCurado") {
      log.debug(`[${this.accountName}] equipe já estava curada`);
    }
  }

  _onWildDeath(ev: Dict): void {
    if (this.session === null) {
      this.session = new HuntSession(this.estado.huntSlug ?? null);
    }
    const s = this.session;
    s.kills += 1;
    const xp = (ev.xpTreinador !== undefined ? ev.xpTreinador : ev.xp ?? 0) || 0;
    const gold = (ev.ouro || 0) + (ev.ouroVendaAuto || 0);
    s.xpGanho += xp;
    s.goldGanho += gold;
    if (this.onKill) {
      this.onKill(xp, gold);
    }
    const slot = ev.slot;
    const drops = (Array.isArray(ev.drops) ? ev.drops : [])
      .filter((d: unknown) => isDict(d) && Boolean(d.nome))
      .map((d: Dict) => ({ name: d.nome, qty: d.qtd ?? 1 }));
    const shiny = Boolean(ev.shiny);
    if (slot !== null && slot !== undefined) {
      delete this._wildHp[slot];
      let ls = this.liveSlots[slot];
      if (!ls) {
        ls = { slot };
        this.liveSlots[slot] = ls;
      }
      ls._t = monotonic();
      ls.state = "corpse";
      ls.hp = 0;
      if (ev.nome) {
        ls.name = ev.nome;
        ls.inferred = false;
      }
      if (ev.pokeId || ev.speciesId) {
        ls.pokeId = ev.pokeId || ev.speciesId;
        ls.inferred = false;
      }
      if (ev.looktype) ls.looktype = ev.looktype;
      if (ev.level !== null && ev.level !== undefined) ls.level = ev.level;
      ls.shiny = Boolean(ls.shiny || shiny);
      ls.xp = xp;
      ls.gold = gold;
      ls.drops = drops;
    }
    this._pushLiveEvent("kill", {
      slot: slot ?? null,
      name: ev.nome ?? null,
      level: ev.level ?? null,
      shiny,
      xp,
      gold,
      drops,
    });
    const dropNames = (Array.isArray(ev.drops) ? ev.drops : []).map((d: Dict) => d.nome);
    log.info(
      `[${this.accountName}] ${ev.nome} morreu (slot=${slot}) xp=${ev.xpTreinador ?? ev.xp} gold=${ev.ouro} drops=${JSON.stringify(dropNames)}`,
    );
  }

  // ------------------------------------------------------------- status
  /**
   * estado.activeId só é usado quando há correspondência inequívoca
   * com estado.pokemons[].id (spec); não assume o primeiro da lista.
   */
  activePokemon(): Dict | null {
    const activeId = this.estado.activeId;
    if (activeId === null || activeId === undefined) return null;
    const pokemons = this.estado.pokemons;
    if (!Array.isArray(pokemons)) return null;
    for (const p of pokemons) {
      if (isDict(p) && p.id === activeId) return p;
    }
    return null;
  }

  _huntTotalSpawns(slug: string | null): number | null {
    if (!slug) return null;
    for (const h of this.huntsCatalog) {
      if (isDict(h) && h.slug === slug) {
        return h.totalSpawns ?? null;
      }
    }
    return null;
  }

  /** Linha de log por ciclo: Pokémon ativo, HP, XP/h, Gold/h, progresso. */
  statusLine(): string {
    const pk = this.activePokemon();
    const pkDesc = pk
      ? `${pk.nome ?? "?"} Lv${pk.level ?? "?"} HP ${pk.hp ?? "?"}/${pk.maxHp ?? "?"}`
      : "Pokémon ativo desconhecido (activeId sem correspondência)";

    const s = this.session;
    if (s === null) {
      return `${pkDesc} | hunt=? (sem sessão ainda)`;
    }

    const total = this._huntTotalSpawns(s.slug);
    const progresso = total ? `${s.kills}/${total} (aprox.)` : `${s.kills} kills`;

    return (
      `${pkDesc} | hunt=${s.slug || "?"} progresso=${progresso} ` +
      `xp/h=${fmtThousands(s.xpPorHora)} gold/h=${fmtThousands(s.goldPorHora)} ` +
      `(${(s.elapsedH * 60).toFixed(1)}min)`
    );
  }
}
