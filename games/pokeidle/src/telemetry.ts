/**
 * Telemetria em tempo real: snapshot das contas + rotas de leitura.
 *
 * Rotas:
 *     GET  /api/telemetry    snapshot atual (JSON)
 *     GET  /api/sprite-atlas índice de retratos do jogo (público)
 *     GET  /api/pokemons     Pokémons das contas (sob demanda)
 *     POST /api/sell-depot   vende o Depot
 * Tempo real pelo tópico "telemetry" do Hub (`TelemetryPublisher`): o snapshot é publicado a
 * cada `interval` segundos só enquanto houver inscritos; um inscrito novo recebe o snapshot atual na hora.
 *
 * Autenticação: middleware de auth.ts. Cabeçalhos de segurança/CSP/arquivos estáticos ficam com o host.
 * Nunca expõe token/device_id das contas. As rotas de gestão ficam em api/admin-api.ts.
 */
import { diskCache } from "./disk-cache.ts";
import {
  BrowserFrameConnection, createLogger, httpRequest, isDict, isNum, json, msgs, now, pyInt, pyRound, sleep, sorted, TaskGroup,
  tx, type Dict, type Hub, type Msg, type Router,
} from "@tavern/core";
import { passePublico } from "./battle-pass.ts";
import { REGION_LABELS, regionOfHunt } from "./maps.ts";
import { huntIsOutland } from "./session-stats.ts";
import { lookOf } from "./sprite-outfit.ts";
import { State, type AccountConnection } from "./connection.ts";
import { ballName, itemMeta } from "./data/game-data.ts";
import { displayName, isZmoveItem, itemIconPath, itemName } from "./item-labels.ts";
import { KNOWN_POTION_IDS, KNOWN_REVIVE_IDS } from "./shop.ts";
import { POTION_NAMES } from "./inventory.ts";
import type { Store } from "./store.ts";
import { validateQuery, F, opt } from "./api/validate.ts";

const log = createLogger("telemetry");

const m = msgs({
  xpPokemon: { pt: "XP Pokémon", en: "Pokémon XP", es: "XP Pokémon" },
  boostGuild: { pt: "Boost Guild", en: "Guild boost", es: "Boost de gremio" },
  rankGuild: { pt: "Rank Guild", en: "Guild rank", es: "Rango de gremio" },
  evento: { pt: "Evento", en: "Event", es: "Evento" },
  atrasados: { pt: "Atrasados", en: "Catch-up", es: "Rezagados" },
  ateNivel: { pt: "até Nv.{alvo}", en: "up to Lv.{alvo}", es: "hasta Nv.{alvo}" },
  atlasIndisponivel: { pt: "atlas indisponível", en: "atlas unavailable", es: "atlas no disponible" },
  contaNaoEncontrada: { pt: "conta não encontrada", en: "account not found", es: "cuenta no encontrada" },
});

const _STATUS: Record<string, string> = {
  [State.ONLINE]: "online",
  [State.PAUSED_COOLDOWN]: "paused_cooldown",
  [State.PAUSED_MANUAL]: "paused_cooldown",
  [State.BLOCKED]: "blocked",
}; // o resto (DISCONNECTED/CONNECTING/AUTHENTICATING) -> "offline"

/** Conversão para inteiro que pode falhar → null. */
function tryInt(x: unknown): number | null {
  try {
    if (typeof x === "string" && x.trim() !== "" && /^\s*[-+]?\d+(\.\d+)?\s*$/.test(x) && x.includes(".")) return null;
    return pyInt(x);
  } catch {
    return null;
  }
}

/** Ids de um set/dict/lista com chaves inteiras (Set<number>, Record<number, ...>, Map, array). */
function idsOf(x: unknown): number[] {
  if (x instanceof Set) return [...x].map(Number);
  if (x instanceof Map) return [...x.keys()].map(Number);
  if (Array.isArray(x)) return x.map(Number);
  if (isDict(x)) return Object.keys(x).map(Number);
  return [];
}

/** dict.get(int) para Record ou Map. */
function lookup(x: unknown, k: number): any {
  if (x instanceof Map) return x.get(k);
  if (isDict(x)) return x[k];
  return undefined;
}

export function _count(raw: Dict | null | undefined, ids: Set<number> | null = null): number {
  let total = 0;
  for (const [k, v] of Object.entries(raw || {})) {
    const ik = tryInt(k);
    const iv = tryInt(v);
    if (ik === null || iv === null) continue;
    if (ids === null || ids.has(ik)) total += iv;
  }
  return total;
}

export const SITE = "https://pokeidle.io";
export const BALL_ICONS: Record<number, string> = {
  1: "/assets/site/assets/ui/ball-poke.png", 2: "/assets/site/assets/ui/ball-great.png",
  3: "/img/ball-super.png", 4: "/assets/site/assets/ui/ball-ultra.png", 5: "/img/ball-beast.png",
};

// Nomes em português para itens raros que o jogo envia em inglês.
export const PT_NAMES: Record<number, string> = {
  70011: "Fragmento de Chave", 70012: "Fragmento de Shiny Stone", 70013: "Fragmento de Bicicleta",
};

export const NOT_RARE_CATEGORIES = new Set(["stone", "heal", "revive"]);

export function _abs(path: string | null | undefined): string | null {
  if (!path) return null;
  return SITE + (path.startsWith("/") ? path : `/assets/${path}`);
}

/** Itens da conta com nome/categoria/raro/ícone. Itens só do servidor (70xxx)
 * vêm do `welcome.itensNossos`; os demais das tabelas de game_data. */
export function itemRows(c: AccountConnection): Dict[] {
  const rows: Dict[] = [];
  for (const [rawId, rawQty] of Object.entries((c.estado.items as Dict) || {})) {
    const iid = tryInt(rawId);
    const qty = tryInt(rawQty);
    if (iid === null || qty === null) continue;
    const nos = lookup(c.itensNossos, iid);
    let name: string;
    let cat: string;
    let rare: boolean;
    let icon: string | null;
    if (nos && Object.keys(nos).length) {
      name = "name" in nos ? nos.name : itemName(iid);
      cat = "category" in nos ? nos.category : "special";
      rare = !!nos.rare;
      icon = nos.icon ?? null;
    } else {
      name = itemName(iid);
      [cat, rare] = itemMeta(iid);
      icon = itemIconPath(iid);
    }
    name = PT_NAMES[iid] ?? displayName(name);
    if (isZmoveItem(iid)) rare = true;
    if (NOT_RARE_CATEGORIES.has(cat)) rare = false; // pedras e poções não contam como raros, mesmo que o jogo marque
    rows.push({ id: iid, name, qty, category: cat, rare, icon: _abs(icon) });
  }
  return sorted(rows, (r) => -r.qty);
}

export function ballRows(c: AccountConnection): Dict[] {
  return c.inventory.balls().map(([i, n, q]: [number, string, number]) => ({ id: i, name: n, qty: q, icon: _abs(BALL_ICONS[i]) }));
}

export function _collectionIds(est: Dict): Set<number> {
  const auto = isDict(est.automation) ? est.automation : {};
  const out = new Set<number>();
  for (const x of auto.pokemonTravado || []) {
    const v = tryInt(x);
    if (v !== null) out.add(v);
  }
  return out;
}

export const _IV_STATS = ["hp", "atk", "def", "spAtk", "spDef", "speed"] as const;
export const _IV_MIN = 1;
export const _IV_MAX = 32;

function tryFloat(x: unknown): number | null {
  if (typeof x === "boolean") return x ? 1 : 0;
  if (typeof x === "number") return x;
  if (typeof x === "string" && x.trim() !== "" && !Number.isNaN(Number(x))) return Number(x);
  return null;
}

/** Espelha `autoColecaoEfetiva` / `autoColecaoValida` de shared/auto-colecao.mjs (7 critérios oficiais). */
export function _normalizeAutoColecao(auto: Dict): Dict {
  const raw = isDict(auto.autoColecao) ? auto.autoColecao : null;
  const cfg: Dict = {
    lendario: { on: true },
    shiny: { on: true },
    pot: { on: true, min: 4 },
    qual: { on: false, min: 1.5 },
    iv: { on: false, min: Object.fromEntries(_IV_STATS.map((s) => [s, _IV_MIN])) },
    nota: { on: false, min: 3.5 },
    potencial: { on: false },
  };
  if (raw === null) {
    cfg.nota.on = !!(auto.autoLockNota9 ?? false);
    const n = tryFloat(auto.autoLockNotaMin);
    if (n !== null && n >= 0 && n <= 10) cfg.nota.min = pyRound(n, 3);
    return cfg;
  }

  for (const key of ["lendario", "shiny", "potencial"]) {
    const v = raw[key];
    if (isDict(v) && typeof v.on === "boolean") cfg[key].on = v.on;
  }
  let v = raw.pot;
  if (isDict(v)) {
    if (typeof v.on === "boolean") cfg.pot.on = v.on;
    if ([2, 3, 4, 5].includes(v.min)) cfg.pot.min = pyInt(v.min);
  }
  v = raw.qual;
  if (isDict(v)) {
    if (typeof v.on === "boolean") cfg.qual.on = v.on;
    const f = tryFloat(v.min);
    if (f !== null) {
      const q = pyRound(f, 1);
      if ([1.1, 1.3, 1.5, 1.6].includes(q)) cfg.qual.min = q;
    }
  }
  v = raw.nota;
  if (isDict(v)) {
    if (typeof v.on === "boolean") cfg.nota.on = v.on;
    const n = tryFloat(v.min);
    if (n !== null && n >= 0 && n <= 10) cfg.nota.min = pyRound(n, 3);
  }
  v = raw.iv;
  if (isDict(v)) {
    if (typeof v.on === "boolean") cfg.iv.on = v.on;
    const mins = v.min;
    if (isDict(mins)) {
      for (const s of _IV_STATS) {
        const ivVal = tryInt(s in mins ? mins[s] : _IV_MIN);
        if (ivVal !== null && ivVal >= _IV_MIN && ivVal <= _IV_MAX) cfg.iv.min[s] = ivVal;
      }
    }
  }
  return cfg;
}

const ivTotal = (ivs: unknown): number =>
  isDict(ivs) ? Object.values(ivs).reduce((a: number, x) => a + (typeof x === "number" ? x : 0), 0) : 0;

/** Lista compacta de Pokémons da conta (servida sob demanda em /api/pokemons). */
export function pokemonRows(c: AccountConnection): Dict[] {
  const accId = `acc${c.acc.index}`;
  const locked = _collectionIds(c.estado);
  const rows: Dict[] = [];
  for (const p of c.inventory.pokemons() as Dict[]) {
    const ivs = p.ivs || {};
    const pid = p.id ?? null;
    const inCol = Number.isInteger(pid) && locked.has(pid);
    rows.push({
      id: pid, account: accId, speciesId: p.speciesId ?? null,
      name: p.nome ?? null, types: p.tipos || [], level: p.level ?? null,
      shiny: !!p.shiny, quality: p.quality ?? null, power: p.poder ?? null,
      grade: p.nota ?? null, slot: p.slot ?? null, ivTotal: ivTotal(ivs),
      ivs: isDict(ivs) ? Object.fromEntries(_IV_STATS.map((s) => [s, pyInt(ivs[s] || 0)])) : null,
      inCollection: inCol,
      caughtAt: p.caughtAt ?? null, looktype: lookOf(p), potency: p.potencia ?? null,
      active: pid !== null && pid === c.estado.activeId, starter: !!p.starter, xpShare: p.heldItemId === 70050,
    });
  }
  return rows;
}

export const ATLAS_TTL_S = 300; // curto: o jogo troca o atlas a cada atualização e posições velhas + imagem nova embaralham os retratos

/** Índice de retratos do jogo. A imagem sempre leva `?v=<versão>`: sem isso o navegador reaproveita a
 * imagem antiga (cache de horas) com as posições novas. */
export function atlasPayload(j: Dict): Dict {
  let image: string = j.image || "/assets/site/assets/maps/marker-atlas.png";
  const version = String(j.version || "");
  if (version && !image.includes("v=")) image += (image.includes("?") ? "&" : "?") + "v=" + version;
  return {
    cell: j.cell ?? 64, cols: j.cols ?? 16, rows: j.rows ?? 1,
    version, image: SITE + image, slots: j.slots ?? {},
  };
}

/** Poção, Ball e Revive equipados no momento (com quantidade), p/ os cards do dashboard. */
export function equippedRows(c: AccountConnection): Dict {
  const est = c.estado;
  const pk = c.hunt.activePokemon();
  const auto: Dict = est.automation || {};
  const potionIds = new Set(idsOf(KNOWN_POTION_IDS));
  const reviveIds = new Set(idsOf(KNOWN_REVIVE_IDS));

  const _itemOpt = (i: number): Dict => {
    const nos = lookup(c.itensNossos, i) || {};
    return {
      id: i, name: nos.name || itemName(i),
      qty: pyInt((est.items || {})[String(i)] || 0), icon: _abs(nos.icon || itemIconPath(i)),
    };
  };

  const held = pk ? (pk.heldItemId ?? null) : null;
  // A automação do jogo é a verdade (o jogador pode trocar a poção lá): só cai na escolha guardada se ela vier vazia.
  let potionId: number | null = ((auto.potionIds ?? []) as unknown[]).find((i) => potionIds.has(i as number)) as number ?? null;
  potionId = potionId || c.acc.potionId || (potionIds.has(held) ? held : null);
  const potion = potionId !== null && potionId !== undefined ? _itemOpt(potionId) : null;

  const ballId = c.acc.ballId || ((auto.ballIds ?? []) as number[])[0] || [...(c.acc.ballPriority ?? [])][0] || null;
  let ball: Dict | null = null;
  if (ballId !== null && ballId !== undefined) {
    ball = {
      id: ballId, name: ballName(ballId),
      qty: pyInt((est.balls || {})[String(ballId)] || 0), icon: _abs(BALL_ICONS[ballId]),
    };
  }

  let reviveId: number | null = ((auto.reviveIds || []) as unknown[]).find((i) => reviveIds.has(i as number)) as number ?? null;
  reviveId = reviveId || (reviveIds.has(c.acc.reviveId as number) ? c.acc.reviveId : null) || 205;
  const revive = reviveId !== null ? _itemOpt(reviveId) : null;

  // Opções do seletor do card (clicar na poção/bola/revive): todos os itens do jogo, com o estoque da conta.
  const options = {
    potion: sorted(potionIds).map(_itemOpt),
    ball: sorted(Object.keys(BALL_ICONS).map(Number)).map((i) => ({
      id: i, name: ballName(i), qty: pyInt((est.balls || {})[String(i)] || 0), icon: _abs(BALL_ICONS[i]),
    })),
    revive: sorted(reviveIds).map(_itemOpt),
  };
  return { potion, ball, revive, options };
}

export function _pendingHunt(c: AccountConnection): Dict | null {
  const slug = c.pendingHunt;
  if (!slug) return null;
  const h = (c.hunts as unknown[]).find((h) => isDict(h) && h.slug === slug) as Dict | undefined;
  const name = h ? (h.nome ?? null) : null;
  return { slug, name: name || slug };
}

/** Mapa onde a conta caça (região) e, em Outland, o nível dela. O painel mostra isso no card. */
export function _mapInfo(c: AccountConnection, slug: string | null): Dict | null {
  const hunt = (c.hunts as unknown[]).find((h) => isDict(h) && h.slug === slug) ?? null;
  const region = regionOfHunt(hunt);
  if (region === null) return null;
  const info: Dict = { region, label: REGION_LABELS[region] || region.charAt(0).toUpperCase() + region.slice(1).toLowerCase(), outland: null };
  if (region === "outland") {
    const t = c.outlandTier();
    info.outland = { tier: t.tier, label: t.rotulo, mult: t.mult };
    info.label = t.rotulo;
  }
  return info;
}

/** Todos os Pokémons na equipe ativa (slot != None, ordenados por slot, mais o ativo se fora de slot). */
export function _teamSnapshot(c: AccountConnection): Dict[] {
  const est = c.estado;
  const activeId = est.activeId ?? null;
  const members: Dict[] = [];
  for (const p of (est.pokemons || []) as unknown[]) {
    if (!isDict(p)) continue;
    const pid = p.id ?? null;
    if ((p.slot ?? null) === null && pid !== activeId) continue;
    members.push({
      id: pid,
      speciesId: p.speciesId ?? null,
      name: p.nome ?? "?",
      level: p.level || 0,
      hp: p.hp || 0,
      maxHp: p.maxHp || 0,
      looktype: lookOf(p),
      shiny: !!p.shiny,
      slot: p.slot ?? null,
      active: pid !== null && pid === activeId,
      quality: p.quality ?? null,
      potency: p.potencia ?? null,
      grade: p.nota ?? null,
      ivTotal: ivTotal(p.ivs || {}),
    });
  }
  return sorted(members, (m) => [m.active ? 0 : 1, m.slot !== null ? m.slot : 999]);
}

/** Novo (aditivo): modo de transporte e portão de automação da conta (ver docs/ARCHITECTURE.md). */
export function _controlSnapshot(c: AccountConnection): Dict {
  const mode = c.mode === "browser" ? "browser" : "direct";
  return {
    mode,
    paused: !!c.automationPaused,
    reason: c.automationPaused ? (c.automationReason ?? null) : null,
    browserOpen: c._activeWs instanceof BrowserFrameConnection && c._activeWs.open,
  };
}

export function _automationSnapshot(c: AccountConnection): Dict {
  const reviveIds = new Set(idsOf(KNOWN_REVIVE_IDS));
  const auto: Dict = c.estado.automation || {};
  const items: Dict = c.estado.items || {};
  const rawLimiar = auto.hpLimiar ?? null;
  let hpLimiarPct: number | null = null;
  if (rawLimiar !== null) {
    const f = tryFloat(rawLimiar);
    hpLimiarPct = f === null ? null : pyRound(f * 100);
  }
  const autoReviveIds = ((auto.reviveIds || []) as unknown[]).filter((i) => reviveIds.has(i as number)) as number[];
  const reviveId = reviveIds.has(c.acc.reviveId as number) ? c.acc.reviveId : (autoReviveIds.length ? autoReviveIds[0]! : 205);
  const boss = isDict(c.estado.boss) ? c.estado.boss : null;
  return {
    autoCatch: !!c.balls.enabled,
    autoPotion: !!c.acc.autoPotion,
    potionThreshold: pyInt(c.acc.potionRestockThreshold),
    potionQty: pyInt(c.acc.potionRestockQty),
    autoBallRestock: !!c.acc.autoBallRestock,
    ballThreshold: pyInt(c.acc.ballRestockThreshold),
    ballQty: pyInt(c.acc.ballRestockQty),
    autoReviveRestock: !!c.acc.autoReviveRestock,
    reviveId: pyInt(reviveId),
    reviveThreshold: pyInt(c.acc.reviveRestockThreshold),
    reviveQty: pyInt(c.acc.reviveRestockQty),
    reviveStock: {
      "205": pyInt(items["205"] || 0),
      "206": pyInt(items["206"] || 0),
    },
    autoPotionFallback: !!c.acc.autoPotionFallback,
    autoCenter: !!c.acc.autoCenter,
    autoCenterHpPct: pyInt(c.acc.autoCenterHpPct),
    goldReserve: pyInt(c.acc.goldReserve),
    huntSlug: c.acc.huntSlug || "",
    autoBestHunt: !!c.acc.autoBestHunt,
    autoBestHuntRegion: c.acc.autoBestHuntRegion || "all",
    autoBestHuntPriority: c.acc.autoBestHuntPriority || "xp",
    autoBestHuntSlug: c.acc.autoBestHuntSlug || "",
    autoPassClaim: !!c.acc.autoPassClaim,
    autoColecao: _normalizeAutoColecao(auto),
    collectionCount: _collectionIds(c.estado).size,
    gameAutoPotion: !!(auto.autoPotion ?? true),
    gameAutoRevive: !!(auto.autoRevive ?? false),
    autoVoltarHunt: !!(auto.autoVoltarHunt ?? false),
    hpLimiar: rawLimiar,
    hpLimiarPct,
    pvpAuto: !!c.pvp.auto,
    autoVendaDepot: auto.autoVendaDepot === true,
    autoPrey: !!(c.acc.autoPrey ?? false),
    bossAuto: boss ? !!boss.auto : false,
    bossAutoKey: boss ? (boss.autoKey ?? null) : null,
  };
}

export const BOOST_META: Record<string, [string | Msg, string]> = {
  xp: ["XP Boost", "/assets/site/assets/loja/exp.png"],
  pokexp: [m.xpPokemon, "/assets/site/assets/loja/boost.png"],
  loot: ["Loot Boost", "/assets/site/assets/loja/loot.png"],
  captura: ["Capture Boost", "/assets/site/assets/loja/catch.png"],
  shiny: ["Shiny Lure", "/assets/site/assets/loja/shinysecretlure.png"],
  vip: ["VIP", "/assets/site/assets/loja/vip.png"],
};

export function _fmtMult(m: unknown): string | null {
  const v = tryFloat(m);
  if (v === null) return null;
  if (v <= 1.0001) return null;
  if (v === Math.trunc(v)) return `×${Math.trunc(v)}`;
  return `×${v.toFixed(2)}`.replace(/0+$/, "").replace(/\.$/, "");
}

const isPyNum = (v: unknown): v is number => typeof v === "number" && !Number.isNaN(v);

/** Boosts ativos na conta agora (loja, VIP, guild, Twitch/Kick, evento, Atrasados). */
export function _boostsSnapshot(c: AccountConnection): Dict[] {
  const est = c.estado;
  const t = c.serverNowMs() || pyInt(est.servidorAgora || 0) || Math.trunc(now() * 1000);
  const loja: Dict = isDict(est.loja) ? est.loja : {};
  const tipos: Dict = c.tiposBoost || {};
  const out: Dict[] = [];

  // 1. Boosts da Loja (xp, pokexp, loot, captura, shiny, etc.)
  const boostsMap: Dict = isDict(loja.boosts) ? loja.boosts : {};
  for (const [key, exp] of Object.entries(boostsMap)) {
    if (!isPyNum(exp) || exp <= t) continue;
    const k = String(key);
    const [metaName, metaIcon] = BOOST_META[k] ?? [k.charAt(0).toUpperCase() + k.slice(1).toLowerCase(), null];
    const tb: Dict = tipos[k] || {};
    const name = tb.nome || tb.name || (typeof metaName === "string" ? metaName : tx(metaName));
    out.push({ key: k, name, detail: _fmtMult(tb.mult), expiresAt: Math.trunc(exp), icon: metaIcon ? _abs(metaIcon) : null });
  }

  // 2. VIP
  const vipAte = loja.vipAte;
  if (isPyNum(vipAte) && vipAte > t) {
    out.push({ key: "vip", name: "VIP", detail: "×1.5 XP", expiresAt: Math.trunc(vipAte), icon: _abs(BOOST_META.vip![1]) });
  }

  // 3. Boost da Guild & Ranking da Guild
  const guild: Dict = isDict(est.guild) ? est.guild : {};
  const guildBoost = guild.boostAte;
  if (isPyNum(guildBoost) && guildBoost > t) {
    out.push({ key: "guild", name: tx(m.boostGuild), detail: null, expiresAt: Math.trunc(guildBoost), icon: null });
  }
  const guildPct = est.guildBonusPct;
  if (isPyNum(guildPct) && guildPct > 0) {
    out.push({ key: "guildRank", name: tx(m.rankGuild), detail: `+${pyRound(guildPct)}% XP`, expiresAt: null, icon: null });
  }

  // 4. Twitch / Kick
  for (const [key, label] of [["twitch", "Twitch"], ["kick", "Kick"]] as const) {
    const live = isDict(est[key]) ? est[key] : null;
    const bonus = live && isDict(live.bonus) ? live.bonus : null;
    const exp = bonus ? bonus.xp : null;
    if (isPyNum(exp) && exp > t) {
      const pct = live!.pct;
      const detail = isPyNum(pct) && pct > 0 ? `+${pyRound(pct)}% XP` : null;
      out.push({ key, name: label, detail, expiresAt: Math.trunc(exp), icon: null });
    }
  }

  // 5. Evento do servidor
  const ev = isDict(est.evento) ? est.evento : null;
  if (ev && isPyNum(ev.terminaEm) && ev.terminaEm > t) {
    const tr = pyInt(ev.xpTreinadorPct || 0);
    const pk = pyInt(ev.xpPokemonPct || 0);
    const pct = Math.max(tr, pk);
    out.push({ key: "evento", name: tx(m.evento), detail: pct > 0 ? `+${pct}% XP` : null, expiresAt: Math.trunc(ev.terminaEm), icon: null });
  }

  // 6. Boost dos Atrasados
  const at = isDict(loja.atrasados) ? loja.atrasados : null;
  const lvl = pyInt(est.level || 0);
  if (at && isPyNum(at.mult) && at.mult > 1 && lvl < pyInt(at.alvo || 0)) {
    const mult = _fmtMult(at.mult);
    const alvo = pyInt(at.alvo);
    out.push({
      key: "atrasados", name: tx(m.atrasados),
      detail: mult ? `${mult} (${tx(m.ateNivel, { alvo })})` : tx(m.ateNivel, { alvo }),
      expiresAt: null, icon: null,
    });
  }
  return out;
}

export function accountSnapshot(c: AccountConnection): Dict {
  const est = c.estado;
  const pk = c.hunt.activePokemon();
  const s = c.hunt.session;
  const inv = c.inventory;
  const summary = inv.pokemonSummary();
  const slug = s ? s.slug : (est.huntSlug ?? null);
  const outland = huntIsOutland(c.hunts, slug);
  const items: Dict = est.items || {};
  return {
    id: `acc${c.acc.index}`,
    nick: c.acc.nick,
    level: est.level || 0,
    status: _STATUS[c.state] ?? "offline",
    state: c.state, // estado detalhado, p/ debug
    paused: !!(c.manualPaused || c.state === State.PAUSED_MANUAL),
    farmPaused: !!c.farmPaused,
    farmPausePending: !!c._farmPausePendingCenter,
    location: c.currentLocation(),
    escapeRopes: pyInt(items["70010"] || 0),
    blocked: c.block ?? null, // {kind, detail} quando o jogo recusou a conta
    lastReason: c.lastReason,
    pokemon: pk && Object.keys(pk).length ? {
      id: pk.id ?? null,
      speciesId: pk.speciesId ?? null,
      name: pk.nome ?? "?",
      hp: pk.hp ?? 0,
      maxHp: pk.maxHp ?? 0,
      level: pk.level ?? null,
      xp: { atual: pk.xp ?? null, nivel: pk.xpNivel ?? null, proximo: pk.xpProximo ?? null },
      looktype: lookOf(pk),
      shiny: !!pk.shiny,
    } : null,
    team: _teamSnapshot(c),
    automation: _automationSnapshot(c),
    control: _controlSnapshot(c),
    xpPerHour: s ? pyRound(s.xpPorHora) : 0,
    goldPerHour: s ? pyRound(s.goldPorHora) : 0,
    xp: { atual: est.xp ?? null, nivel: est.xpNivel ?? null, proximo: est.xpProximo ?? null },
    hunt: s ? { slug: s.slug, kills: s.kills, minutes: pyRound(s.elapsedH * 60, 1) } : null,
    vip: ((est.loja || {}).vipAte ?? 0) > (est.servidorAgora || 0),
    boosts: _boostsSnapshot(c),
    huntName: s ? s.nome : null,
    map: _mapInfo(c, slug),
    pass: passePublico(est.passe ?? null),
    // Em combate a conta não troca de hunt: tempo restante e a hunt que está na fila (se houver).
    combatLockMs: c.combatLockMs(),
    huntPending: _pendingHunt(c),
    session: {
      startedAt: c.sessionStarted ? Math.trunc(c.sessionStarted * 1000) : null,
      items: { ...c.sessionItems.gained },
      shinies: { seen: c.shinies.seen, captured: c.shinies.captured },
      outland, // o painel mostra shinies fora de Outland e itens raros em Outland
    },
    equipped: equippedRows(c),
    gold: est.gold || 0,
    gems: est.orbs || 0,
    diamonds: est.diamonds || 0,
    potions: _count(est.items, new Set(idsOf(POTION_NAMES))),
    balls: _count(est.balls),
    captured: {
      session: c.balls.caught,
      failed: c.balls.failed,
      total: summary.total,
      shiny: summary.shiny,
    },
    inventory: {
      balls: ballRows(c),
      items: itemRows(c),
      pokedexSpecies: inv.pokedexSpeciesCount(),
    },
  };
}

// ---------------------------------------------------------------- últimos dados conhecidos
// Ao abrir o app a conexão começa vazia (nível 0, gold 0) até o jogo responder. Em vez de mostrar a conta zerada,
// o painel recebe o último retrato bom (salvo em disco) marcado `stale`, com o estado atual por cima.

/** Campos que sempre vêm da conexão atual, nunca do retrato salvo. */
const LIVE_KEYS = ["id", "nick", "status", "state", "paused", "farmPaused", "farmPausePending", "blocked", "lastReason",
  "automation", "control", "combatLockMs", "huntPending", "session"] as const;
const LAST_KNOWN_SAVE_S = 20; // grava no disco no máximo a cada 20 s por conta

const lastKnown = new Map<string, { snap: Dict; at: number; savedAt: number }>();
const lastKnownMiss = new Set<string>(); // contas sem arquivo salvo: não procura no disco a cada segundo

/** Só para testes: simula fechar o app (a memória some, o disco fica). */
export function _resetLastKnown(): void {
  lastKnown.clear();
  lastKnownMiss.clear();
}

const hasGameData = (snap: Dict) => pyInt(snap.level || 0) > 0;

export function withLastKnown(snap: Dict): Dict {
  const id = String(snap.id ?? "");
  if (!/^acc\d+$/.test(id)) return snap;
  const key = `accounts/${id}.json`;
  const t = now();
  if (hasGameData(snap)) {
    const prev = lastKnown.get(id);
    const savedAt = prev?.savedAt ?? 0;
    lastKnown.set(id, { snap, at: t, savedAt });
    if (t - savedAt >= LAST_KNOWN_SAVE_S) {
      diskCache.writeJson(key, { at: t, snap });
      lastKnown.get(id)!.savedAt = t;
      lastKnownMiss.delete(id);
    }
    return snap;
  }
  let hit = lastKnown.get(id);
  if (!hit && !lastKnownMiss.has(id)) {
    const saved = diskCache.readJson<Dict>(key);
    if (saved && isDict(saved.data) && isDict(saved.data.snap) && isPyNum(saved.data.at)) {
      hit = { snap: saved.data.snap, at: saved.data.at, savedAt: saved.data.at };
      lastKnown.set(id, hit);
    } else {
      lastKnownMiss.add(id);
    }
  }
  if (!hit) return snap;
  const out: Dict = { ...hit.snap, xpPerHour: 0, goldPerHour: 0, stale: true, staleAt: Math.trunc(hit.at * 1000) };
  for (const k of LIVE_KEYS) if (k in snap) out[k] = snap[k];
  return out;
}

export function buildSnapshot(conns: AccountConnection[], _store: Store | null = null): Dict {
  return {
    type: "snapshot",
    ts: Math.trunc(now() * 1000),
    accounts: conns.map((c) => withLastKnown(accountSnapshot(c))),
  };
}

export type ConnsSource = AccountConnection[] | (() => AccountConnection[]);
const resolveConns = (conns: ConnsSource) => (typeof conns === "function" ? conns() : conns);

/**
 * Publica `buildSnapshot()` no tópico "telemetry" a cada `interval` s,
 * só enquanto houver inscritos; quem se inscreve recebe o snapshot atual na hora (`hub.setInitial`).
 */
export class TelemetryPublisher {
  hub: Hub;
  conns: ConnsSource;
  store: Store | null;
  interval: number;
  tasks: TaskGroup | null = null;

  constructor(hub: Hub, conns: ConnsSource, store: Store | null = null, interval = 1.0) {
    this.hub = hub;
    this.conns = conns;
    this.store = store;
    this.interval = interval;
    hub.setInitial("telemetry", () => [this.snapshot()]);
  }

  snapshot(): Dict {
    return buildSnapshot(resolveConns(this.conns), this.store);
  }

  start(): void {
    if (this.tasks) return;
    this.tasks = new TaskGroup();
    this.tasks.spawn("telemetry", async (signal) => {
      while (!signal.aborted) {
        if (this.hub.subscribers("telemetry") > 0) {
          try {
            this.hub.publish("telemetry", this.snapshot());
          } catch (e) {
            log.exception("falha ao montar o snapshot", e);
          }
        }
        await sleep(this.interval, signal);
      }
    });
  }

  async stop(): Promise<void> {
    const t = this.tasks;
    this.tasks = null;
    await t?.cancelAll();
  }
}

/** Rotas de telemetria (as de gestão ficam em api/*). */
export function registerTelemetryRoutes(router: Router, conns: ConnsSource, store: Store | null = null): void {

  router.get("/api/telemetry", () => buildSnapshot(resolveConns(conns), store));

  const atlasCache: { exp?: number; data?: Dict } = {};

  /** Proxy (com cache) do índice de retratos do jogo: o site não envia CORS. */
  router.get("/api/sprite-atlas", async () => {
    if (!atlasCache.data) {
      // Abertura do app: responde com o último atlas salvo e busca o novo na próxima pedida (a UI repete sozinha).
      const saved = diskCache.readJson<Dict>("atlas.json");
      if (saved && isDict(saved.data)) {
        atlasCache.data = saved.data;
        atlasCache.exp = now() + 30;
      }
    }
    if ((atlasCache.exp ?? 0) < now()) {
      try {
        const r = await httpRequest(`${SITE}/assets/site/assets/maps/marker-atlas.json`, { timeout: 15 });
        const j = JSON.parse(r.text());
        atlasCache.data = atlasPayload(j);
        atlasCache.exp = now() + ATLAS_TTL_S;
        diskCache.writeJson("atlas.json", atlasCache.data);
      } catch {
        if (!atlasCache.data) return json(502, { error: tx(m.atlasIndisponivel) });
        atlasCache.exp = now() + 60; // mantém o último bom e tenta de novo logo
      }
    }
    return json(200, atlasCache.data, { "cache-control": `max-age=${ATLAS_TTL_S}` });
  });

  router.get("/api/pokemons", (req) => {
    const q = validateQuery(req, { account: opt(F.str()) });
    const rows: Dict[] = [];
    for (const c of resolveConns(conns)) {
      if ([null, "", `acc${c.acc.index}`].includes(q.account)) rows.push(...pokemonRows(c));
    }
    return { ts: Math.trunc(now() * 1000), pokemons: rows };
  });

  /** Vende o Depot (shop.sellAllPokemons, spec do protocolo §17) de uma conta ou de todas.
   * AÇÃO IRREVERSÍVEL no jogo — a confirmação ao usuário é feita no dashboard antes desta chamada;
   * aqui só se executa o comando. */
  router.post("/api/sell-depot", async (req) => {
    const q = validateQuery(req, { account: opt(F.str()) });
    const targets = resolveConns(conns).filter((c) => [null, "", `acc${c.acc.index}`].includes(q.account));
    if (!targets.length) return json(404, { error: tx(m.contaNaoEncontrada) });

    const sellOne = async (c: AccountConnection): Promise<Dict> => {
      const accId = `acc${c.acc.index}`;
      try {
        const r = await c.shop.sellAllPokemons();
        return { account: accId, nick: c.acc.nick, ok: true, ...r };
      } catch (e) {
        if (!(e instanceof Error) || e.name === "AbortError") throw e;
        return { account: accId, nick: c.acc.nick, ok: false, error: e.message };
      }
    };
    return { results: await Promise.all(targets.map(sellOne)) };
  });
}

/** Re-export p/ quem só precisa saber se um valor é número. */
export { isNum };
