/**
 * Testes focados nos managers: config, hunt, balls, shop, inventory, market e notify.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { plainBox, sleep, type Dict, type FrameSink } from "@tavern/core";
import { BallManager } from "../src/balls.ts";
import {
  buildAccountConfig,
  externalLoginWaitS,
  isAllowedWsUrl,
  EXTERNAL_LOGIN_CLOSE_CODES,
  setExternalLoginWaitMin,
} from "../src/config.ts";
import { HuntManager } from "../src/hunt.ts";
import { InventoryView } from "../src/inventory.ts";
import { MarketClient, MarketError } from "../src/market.ts";
import { DailyStats, discordSafeEmbed, embedToTelegramHtml, fmtDuration, GOLD, GREEN, Notifier, TELEGRAM_MAX_TEXT } from "../src/notify.ts";
import http from "node:http";
import { AccountManager } from "../src/manager.ts";
import { Store } from "../src/store.ts";
import {
  AutoRestock,
  ballIdsResolver,
  potionIdsResolver,
  reviveIdsResolver,
  ShopManager,
} from "../src/shop.ts";

class FakeWS implements FrameSink {
  sent: Dict[] = [];
  onSend: ((frame: Dict) => void) | null = null;

  async send(raw: string): Promise<void> {
    const msg = JSON.parse(raw);
    this.sent.push(msg);
    this.onSend?.(msg);
  }
}

// ------------------------------------------------------------------ config
describe("config", () => {
  it("buildAccountConfig sets defaults including mode/autoPauseOnInput/autoResumeMinutes", () => {
    const acc = buildAccountConfig({
      id: 3,
      nick: "Ash",
      token: "tok_abc",
      device_id: "dev-1",
    });
    expect(acc.index).toBe(3);
    expect(acc.name).toBe("ACC3:Ash");
    expect(acc.autoCatch).toBe(true);
    expect(acc.mode).toBe("direct");
    expect(acc.autoPauseOnInput).toBe(true);
    expect(acc.autoResumeMinutes).toBe(5);

    const browserAcc = buildAccountConfig({
      id: 4,
      nick: "Misty",
      token: "tok_xyz",
      device_id: "dev-2",
      options: {
        mode: "browser",
        auto_pause_on_input: false,
        auto_resume_minutes: 0,
        ball_priority: "4, 2",
      },
    });
    expect(browserAcc.mode).toBe("browser");
    expect(browserAcc.autoPauseOnInput).toBe(false);
    expect(browserAcc.autoResumeMinutes).toBe(0);
    expect(browserAcc.ballPriority).toEqual([4, 2]);
  });

  it("external login wait is configurable and clamped", () => {
    expect(externalLoginWaitS()).toBe(300);
    setExternalLoginWaitMin(12);
    expect(externalLoginWaitS()).toBe(720);
    setExternalLoginWaitMin("lixo");
    expect(externalLoginWaitS()).toBe(300);
    setExternalLoginWaitMin(0);
    expect(externalLoginWaitS()).toBe(60);
    setExternalLoginWaitMin(5);
    expect(externalLoginWaitS()).toBe(300);
  });

  it("validates allowed WS URLs and parses close codes", () => {
    expect(isAllowedWsUrl("wss://pokeidle.io")).toBe(true);
    expect(isAllowedWsUrl("wss://s1.pokeidle.io/ws")).toBe(true);
    expect(isAllowedWsUrl("ws://pokeidle.io")).toBe(false);
    expect(isAllowedWsUrl("wss://evil.example")).toBe(false);
    expect(EXTERNAL_LOGIN_CLOSE_CODES.has(4001)).toBe(true);
  });
});

// ------------------------------------------------------------------ hunt
describe("HuntManager", () => {
  it("merges estado patches with pkMud by id and removes pkFora", () => {
    const estado: Dict = {
      activeId: 1,
      pokemons: [
        { id: 1, nome: "Pikachu", level: 50, hp: 100, maxHp: 100 },
        { id: 2, nome: "Rattata", level: 10 },
      ],
    };
    const hm = new HuntManager("ACC1:Ash", estado, []);
    hm.handleFrame({
      t: "estado",
      estado: {
        gold: 999,
        pkMud: [
          { id: 1, hp: 80 },
          { id: 3, nome: "Eevee", level: 15 },
        ],
        pkFora: [2],
      },
    });
    expect(estado.gold).toBe(999);
    expect(estado.pokemons).toEqual([
      { id: 1, nome: "Pikachu", level: 50, hp: 80, maxHp: 100 },
      { id: 3, nome: "Eevee", level: 15 },
    ]);
    expect(hm.activePokemon()?.nome).toBe("Pikachu");
  });

  it("tracks hunt confirmation, battle events, kills, and commands", async () => {
    const ws = new FakeWS();
    const estado: Dict = { activeId: 1, pokemons: [{ id: 1, nome: "Charizard", level: 90, hp: 200, maxHp: 200 }] };
    const catalog = [{ slug: "tower", totalSpawns: 10, especies: [{ pokeId: 92, nome: "Gastly", pontos: 5 }] }];
    const hm = new HuntManager("ACC1:Ash", estado, catalog);
    hm.bind(ws);
    const kills: Array<[number, number]> = [];
    hm.onKill = (xp, gold) => kills.push([xp, gold]);

    await hm.selectHunt("tower");
    await hm.goToCenter();
    await hm.forfeitCombat();
    await hm.useEscapeRope();
    await hm.selectOutlandTier(2);
    expect(ws.sent).toEqual([
      { t: "hunt.select", slug: "tower" },
      { t: "centro.ir" },
      { t: "centro.desistir" },
      { t: "item.use", itemId: 70010 },
      { t: "outland.tier", tier: 2 },
    ]);

    hm.handleFrame({
      t: "batalha",
      ev: [
        { k: "hunt", slug: "tower", nome: "Pokémon Tower" },
        { k: "ataque", slot: 1, hpAlvo: 50, hpMaxAlvo: 100, golpe: "Flamethrower", dano: 50 },
        { k: "morte", quem: "selvagem", slot: 1, nome: "Gastly", xpTreinador: 120, ouro: 50, ouroVendaAuto: 10 },
        { k: "bola", slot: 1, nome: "Gastly", sucesso: true, shiny: true, chance: 0.5, ballId: 1 },
      ],
    });

    expect(hm.session?.kills).toBe(1);
    expect(hm.session?.xpGanho).toBe(120);
    expect(hm.session?.goldGanho).toBe(60);
    expect(kills).toEqual([[120, 60]]);
    expect(hm.liveSlots[1]?.state).toBe("caught");
    expect(hm.liveSlots[1]?.shiny).toBe(true);
    expect(hm.statusLine()).toContain("Charizard Lv90 HP 200/200");
    expect(hm.statusLine()).toContain("1/10 (aprox.)");
  });
});

// ------------------------------------------------------------------ balls
describe("BallManager", () => {
  it("picks automation ball first, falls back to priority, throws FIFO, and respects pause gate", async () => {
    let paused = true;
    const ws = new FakeWS();
    const estado: Dict = {
      balls: { "1": 10, "4": 5 },
      automation: { ballIds: [4] },
    };
    const bm = new BallManager("ACC1:Ash", estado, [1, 2, 3, 4], {
      enabled: true,
      isAutomationPaused: () => paused,
    });
    bm.bind(ws);

    bm.handleFrame({
      t: "batalha",
      ev: [
        { k: "morte", quem: "selvagem", slot: 2 },
        { k: "morte", quem: "selvagem", slot: 1 },
      ],
    });
    // While paused, _tick skips throwing
    await bm._tick();
    expect(ws.sent).toEqual([]);

    // Unpause -> throws Ultra Ball (4) at slot 2 first (FIFO)
    paused = false;
    await bm._tick();
    expect(ws.sent).toEqual([{ t: "ball.throw", ballId: 4, slot: 2 }]);

    // Result increments caught/failed even when paused
    paused = true;
    bm.handleFrame({ t: "batalha", ev: [{ k: "bola", slot: 2, sucesso: true, ballId: 4, chance: 0.8 }] });
    expect(bm.caught).toBe(1);
    expect(bm.failed).toBe(0);

    // Automation ball empty -> falls back to ballPriority
    estado.balls["4"] = 0;
    expect(bm._pickBall()).toBe(1);
  });
});

// ------------------------------------------------------------------ shop
describe("ShopManager & AutoRestock", () => {
  it("resolves potion, ball, and revive ids faithfully", () => {
    const estado: Dict = {
      automation: { potionIds: [203, 200], ballIds: [4, 1], reviveIds: [206] },
    };
    expect(potionIdsResolver(estado, () => null, null)()).toEqual([203]);
    expect(potionIdsResolver(estado, () => null, 70070)()).toEqual([70070]);
    expect(potionIdsResolver({}, () => ({ heldItemId: 204 }), null)()).toEqual([204]);

    expect(ballIdsResolver(estado, [1, 2], null)()).toEqual([4]);
    expect(ballIdsResolver({ automation: { ballIds: [5] } }, [1, 2], null)()).toEqual([]); // Beast Ball not buyable
    expect(ballIdsResolver({}, [1, 2], null)()).toEqual([1]);

    expect(reviveIdsResolver(estado, null)()).toEqual([206]);
    expect(reviveIdsResolver({}, null)()).toEqual([205]);
  });

  it("restocks below threshold, respects gold reserve & automation pause gate, and confirms buy/sell", async () => {
    let paused = true;
    const ws = new FakeWS();
    const estado: Dict = { gold: 50_000, items: { "200": 3 } };
    const shop = new ShopManager("ACC1:Ash", estado);
    shop.bind(ws);
    const errors: string[] = [];
    shop.onBuyError = (_k, _id, _q, reason) => errors.push(reason);

    const restock = new AutoRestock("ACC1:Ash", estado, shop, {
      kind: "item",
      getIds: () => [200],
      threshold: 10,
      qty: 100,
      goldReserve: () => 10_000,
      isAutomationPaused: () => paused,
    });

    // Paused -> skips
    await restock.checkAndRestock();
    expect(ws.sent).toEqual([]);

    // Below gold reserve -> blocks and emits alert
    paused = false;
    estado.gold = 5_000;
    await restock.checkAndRestock();
    expect(ws.sent).toEqual([]);
    expect(errors[0]).toContain("10,000 Gold");

    // Above gold reserve -> buys once and awaits confirmation
    estado.gold = 50_000;
    await restock.checkAndRestock();
    expect(ws.sent).toEqual([{ t: "shop.buy", kind: "item", id: 200, qty: 100 }]);
    expect(shop.awaitingConfirmation).toBe(true);

    // Confirm compra
    shop.handleFrame({ t: "batalha", ev: [{ k: "compra", nome: "Small Potion", qtd: 100, gasto: 5000 }] });
    expect(shop.awaitingConfirmation).toBe(false);

    // sellAllPokemons (explicit action) works even while automation is paused
    paused = true;
    ws.onSend = (f) => {
      if (f.t === "shop.sellAllPokemons") {
        queueMicrotask(() =>
          shop.handleFrame({ t: "batalha", ev: [{ k: "venda", nome: "Depot", qtd: 12, ganho: 3000 }] }),
        );
      }
    };
    const sold = await shop.sellAllPokemons(1);
    expect(sold).toEqual({ label: "Depot", qty: 12, gained: 3000 });
  });
});

// ------------------------------------------------------------------ inventory
describe("InventoryView", () => {
  it("formats balls, items, potions, pokemon summary, and reports", () => {
    const inv = new InventoryView({
      balls: { "4": 2, "1": 10 },
      items: { "200": 5, "70070": 15, "999999": 3 },
      pokemons: [
        { id: 1, nome: "Pikachu", slot: 0, poder: 500, shiny: false },
        { id: 2, nome: "Gyarados", slot: null, poder: 1200, shiny: true },
      ],
      pokedex: { "25": { k: 1, c: 1 }, "130": { k: 2, c: 1 } },
    });
    expect(inv.balls().map((b) => [b[0], b[2]])).toEqual([
      [1, 10],
      [4, 2],
    ]);
    expect(inv.potions().map((p) => p[0])).toEqual([70070, 200]);
    expect(inv.pokemonSummary()).toEqual({
      total: 2,
      shiny: 1,
      no_time: 1,
      maior_poder: ["Gyarados", 1200],
    });
    expect(inv.pokedexSpeciesCount()).toBe(2);
    expect(inv.summaryLine()).toContain("pokemons=2 shiny=1");
    expect(inv.fullReport()).toContain("Pokédex: 2 espécies registradas");
  });
});

// ------------------------------------------------------------------ market
describe("MarketClient", () => {
  function makeClient() {
    const ws = new FakeWS();
    const mc = new MarketClient("acc1", {});
    mc.bind(ws);
    return { mc, ws };
  }

  it("matches item response and ignores mismatched responses", async () => {
    const { mc, ws } = makeClient();
    ws.onSend = () => {
      queueMicrotask(() => {
        mc.handleFrame({ t: "market", aba: "item", itemId: 99, moeda: "gold", linhas: [] });
        mc.handleFrame({ t: "market", aba: "item", itemId: 23, moeda: "gold", linhas: [{ id: 1 }] });
      });
    };
    const res = await mc.item(23, "gold");
    expect(res.linhas).toEqual([{ id: 1 }]);
    expect(ws.sent[0]).toEqual({ t: "market.item", itemId: 23, moeda: "gold" });
  });

  it("rejects bad currency and times out requests", async () => {
    const { mc } = makeClient();
    await expect(mc.item(1, "usdt")).rejects.toThrow(MarketError);
    await expect(mc.request({ t: "market.medias" }, () => false, 0.05)).rejects.toThrow(MarketError);
  });

  it("history uses seq", async () => {
    const { mc, ws } = makeClient();
    ws.onSend = (msg) => {
      queueMicrotask(() =>
        mc.handleFrame({ t: "market", aba: "historicoGlobal", seq: msg.seq, linhas: [{ bruto: 5 }] }),
      );
    };
    const res = await mc.historico("global", 0, { tipo: "item", itemId: 23 });
    expect(res.linhas).toEqual([{ bruto: 5 }]);
    expect(ws.sent[0]).toMatchObject({ t: "market.historicoGlobal", itemId: 23 });
  });

  it("comprar handles comprado, perdeu_sorteio, recusado, indisponivel, and timeout", async () => {
    const { mc, ws } = makeClient();

    ws.onSend = () =>
      queueMicrotask(() =>
        mc.handleFrame({
          t: "batalha",
          ev: [{ k: "marketComprado", descricao: "1× Sun Stone", total: 86000, moeda: "gold" }],
        }),
      );
    const r1 = await mc.comprar(5, 1, 86000, "gold");
    expect(r1.status).toBe("comprado");
    expect(r1.total).toBe(86000);
    expect(ws.sent[0]).toEqual({ t: "market.comprar", id: 5, qtd: 1, preco: 86000, moeda: "gold" });

    ws.onSend = () =>
      queueMicrotask(() =>
        mc.handleFrame({
          t: "batalha",
          ev: [
            { k: "aviso", msg: "market.sorteio" },
            { k: "aviso", msg: "market.sorteioPerdeu" },
          ],
        }),
      );
    expect((await mc.comprar(6, 1, 10, "gold")).status).toBe("perdeu_sorteio");

    ws.onSend = () =>
      queueMicrotask(() => mc.handleFrame({ t: "batalha", ev: [{ k: "aviso", msg: "market.semSaldo" }] }));
    const r3 = await mc.comprar(7, 1, 10, "gold");
    expect(r3.status).toBe("recusado");
    expect(r3.detail).toContain("semSaldo");

    ws.onSend = () =>
      queueMicrotask(() => mc.handleFrame({ t: "batalha", ev: [{ k: "aviso", msg: "esse anúncio já saiu" }] }));
    expect((await mc.comprar(8, 1, 10, "gold")).status).toBe("indisponivel");

    ws.onSend = null;
    expect((await mc.comprar(9, 1, 10, "gold", 0.05)).status).toBe("timeout");
  });

  it("an error from another screen doesn't settle a pending buy; a market refusal does", async () => {
    const { mc, ws } = makeClient();
    ws.onSend = () =>
      queueMicrotask(() => {
        mc.handleFrame({ t: "erro", chave: "chat.espera" }); // outra tela: ignorado
        mc.handleFrame({
          t: "batalha",
          ev: [{ k: "marketComprado", descricao: "2× Sun Stone", total: 200, moeda: "gold" }],
        });
      });
    expect((await mc.comprar(10, 2, 100, "gold")).status).toBe("comprado");

    ws.onSend = () => queueMicrotask(() => mc.handleFrame({ t: "erro", chave: "market.semSaldo" }));
    const r = await mc.comprar(11, 1, 10, "gold");
    expect(r).toMatchObject({ status: "recusado", detail: "market.semSaldo" });
  });

  it("a late 'comprado' goes to the timed-out buy with the exact total, never to another pending buy", async () => {
    const { mc, ws } = makeClient();
    ws.onSend = null;
    const a = await mc.comprar(20, 3, 100, "gold", 0.05); // expira: vira órfã
    expect(a.status).toBe("timeout");

    // compra B no ar quando a confirmação atrasada de A chega
    const b = mc.comprar(21, 1, 50, "gold", 0.5);
    await sleep(0.01);
    mc.handleFrame({ t: "batalha", ev: [{ k: "marketComprado", descricao: "3× Rare Candy", total: 300, moeda: "gold" }] });
    expect(await a.late).toMatchObject({ status: "comprado", total: 300 });
    // B não foi marcada com o total de A
    mc.handleFrame({ t: "batalha", ev: [{ k: "marketComprado", descricao: "1× Potion", total: 50, moeda: "gold" }] });
    expect(await b).toMatchObject({ status: "comprado", total: 50 });

    // Sem total exato e com órfã ainda no prazo: não adivinha
    const c = await mc.comprar(22, 1, 70, "gold", 0.05);
    const d = mc.comprar(23, 1, 80, "gold", 0.1);
    await sleep(0.01);
    mc.handleFrame({ t: "batalha", ev: [{ k: "marketComprado", descricao: "1× ???", total: 999, moeda: "gold" }] });
    expect((await d).status).toBe("timeout");
    mc.unbind(); // desconectar encerra as órfãs sem resultado
    expect(await c.late).toBeNull();
  });

  it("a timed-out buy stops waiting after the orphan window", async () => {
    const { mc, ws } = makeClient();
    ws.onSend = null;
    const a = await mc.comprar(30, 1, 10, "gold", 0.02, 0.05);
    expect(await a.late).toBeNull();
  });

  it("tracks clock offset from estado and cancels waiters on unbind", async () => {
    const { mc } = makeClient();
    mc.handleFrame({ t: "estado", estado: { servidorAgora: Date.now() + 5000 } });
    expect(mc.clockOffsetMs).toBeGreaterThan(4000);
    expect(mc.clockOffsetMs).toBeLessThan(6000);

    const pending = mc.request({ t: "market.medias" }, () => false, 5);
    await sleep(0.05);
    mc.unbind();
    await expect(pending).rejects.toThrow(MarketError);
  });
});

// ------------------------------------------------------------------ notify
describe("Notifier & DailyStats", () => {
  it("discord payload keeps webhook name and formats telegram html", () => {
    const n1 = new Notifier("https://discord.example/api/webhooks/1/x");
    n1.send("Conta", "texto", GREEN);
    const payload = n1._queue.getNowait();
    expect("username" in payload).toBe(false);
    expect(payload.embeds).toHaveLength(1);

    const n2 = new Notifier("", {
      telegramToken: "123456:ABCDEF1234567890abcdef",
      telegramChatId: "-100999",
    });
    expect(n2.enabled).toBe(true);
    expect(n2.discordActive).toBe(false);
    expect(n2.telegramActive).toBe(true);
    n2.send("Ash", "✨ capturou um shiny **Gengar**!", GOLD, [["Total no dia", "2", true]]);
    const item = n2._queue.getNowait();
    const html = embedToTelegramHtml(item.embeds[0]);
    expect(html).toContain("<b>Ash</b>");
    expect(html).toContain("<b>Gengar</b>");
    expect(html).toContain("• <b>Total no dia:</b> 2");

    // 5th-arg options object compatibility
    n2.send("Ash", "teste", GREEN, null, { targets: ["telegram"], thumbnail: "https://x/a.png" });
    const item2 = n2._queue.getNowait();
    expect(item2._targets).toEqual(["telegram"]);
    expect(item2.embeds[0].thumbnail).toEqual({ url: "https://x/a.png" });
  });

  it("formats durations", () => {
    expect(fmtDuration(45)).toBe("45s");
    expect(fmtDuration(125)).toBe("2min05s");
    expect(fmtDuration(3665)).toBe("1h01min");
  });

  it("DailyStats computes period with Intl timezone, persists, and sends report", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "daily-test-"));
    const file = path.join(dir, "daily.json");
    try {
      const ds = new DailyStats(file, 6, "America/Sao_Paulo");
      // 05:30 Sao Paulo (08:30 UTC) with reportHour=6 -> previous day
      expect(ds.currentPeriod(Date.UTC(2026, 10, 22, 8, 30, 0))).toBe("2026-11-21");
      // 06:00 Sao Paulo (09:00 UTC) with reportHour=6 -> current day
      expect(ds.currentPeriod(Date.UTC(2026, 10, 22, 9, 0, 0))).toBe("2026-11-22");

      ds.addKill("Ash", 1000, 500);
      ds.addItem("Ash", "boss", 2);
      expect(ds.hasData()).toBe(true);

      const notifier = new Notifier("https://discord.example/w");
      ds.sendReport(notifier);
      const report = notifier._queue.getNowait();
      expect(report.embeds[0].title).toContain("Relatório diário");
      expect(report.embeds[0].fields[0].value).toContain("1,000");

    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("changing the report hour or timezone mid-day relabels the current period without an extra report", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "daily-test-"));
    vi.useFakeTimers();
    try {
      const reports: string[] = [];
      const notifier = { send: (title: string) => reports.push(title) } as unknown as Notifier;
      vi.setSystemTime(Date.UTC(2026, 10, 29, 6, 0)); // 03:00 em São Paulo
      const ds = new DailyStats(path.join(dir, "d.json"), 0, "America/Sao_Paulo");
      ds.addKill("Ash", 100, 10);
      expect(ds.period).toBe("2026-11-29");

      ds.setSchedule(6, "America/Sao_Paulo"); // passa a virar às 06:00
      ds.rollOver(notifier);
      expect(reports).toEqual([]); // nenhum relatório parcial na hora
      expect(ds.period).toBe("2026-11-28"); // o dia em andamento, pelo novo horário
      expect(ds.hasData()).toBe(true); // contadores preservados

      vi.setSystemTime(Date.UTC(2026, 10, 29, 9, 0)); // 06:00 em São Paulo
      ds.rollOver(notifier);
      expect(reports).toHaveLength(1); // um relatório só, na virada nova
      expect(reports[0]).toContain("28/11/2026");

      // Fuso: mesma coisa (nenhum relatório extra ao mudar)
      ds.addKill("Ash", 1, 1);
      ds.setSchedule(6, "Asia/Tokyo");
      ds.rollOver(notifier);
      expect(reports).toHaveLength(1);
    } finally {
      vi.useRealTimers();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a period that had already ended under the old schedule is still reported", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "daily-test-"));
    const file = path.join(dir, "d.json");
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.UTC(2026, 10, 28, 20, 0)); // 28/11 17:00 em São Paulo
      const old = new DailyStats(file, 0, "America/Sao_Paulo");
      old.addKill("Ash", 100, 10);
      old.save();
      // O app ficou fechado e abriu no dia seguinte com outro horário de relatório
      vi.setSystemTime(Date.UTC(2026, 10, 29, 20, 0));
      const ds = new DailyStats(file, 0, "America/Sao_Paulo");
      ds.setSchedule(6, "America/Sao_Paulo");
      const reports: string[] = [];
      ds.rollOver({ send: (title: string) => reports.push(title) } as unknown as Notifier);
      expect(reports).toHaveLength(1);
      expect(reports[0]).toContain("28/11/2026");
    } finally {
      vi.useRealTimers();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("AccountManager automation defaults", () => {
  it("always starts automation paused on add, preserves across mode switch, and resets on token relogin", async () => {
    const store = new Store(":memory:", plainBox);
    const mgr = new AccountManager(store, new Notifier(""), new DailyStats("", 0, "UTC"), { browser: null });
    const id = mgr.add({
      nick: "Ash",
      token: "tok_" + "a".repeat(20),
      device_id: "dev-12345678",
      enabled: true,
      options: { mode: "browser" },
    });
    const conn1 = mgr.get(id)!;
    expect(conn1.automationPaused).toBe(true);
    expect(conn1.automationReason).toBe("manual");

    conn1.setAutomationPaused(false, "manual");
    await mgr.update(id, { options: { mode: "direct" } });
    const conn2 = mgr.get(id)!;
    expect(conn2).not.toBe(conn1);
    expect(conn2.automationPaused).toBe(false);

    await mgr.update(id, { token: "tok_" + "b".repeat(20) }, { resetAutomation: true });
    const conn3 = mgr.get(id)!;
    expect(conn3.automationPaused).toBe(true);
    expect(conn3.automationReason).toBe("manual");

    await mgr._stop(id);
  });

  it("a temporary pause from touching the game window doesn't become a permanent manual pause on restart", async () => {
    const store = new Store(":memory:", plainBox);
    const mgr = new AccountManager(store, new Notifier(""), new DailyStats("", 0, "UTC"), { browser: null });
    const id = mgr.add({ nick: "Ash", token: "tok_" + "a".repeat(20), device_id: "dev-12345678", enabled: true });
    mgr.get(id)!.setAutomationPaused(false, "manual");
    mgr.get(id)!.setAutomationPaused(true, "user-input"); // mexeu na janela do jogo
    await mgr.update(id, { options: { auto_resume_minutes: 10 } }); // salvou uma opção da conta → restart
    const conn = mgr.get(id)!;
    expect(conn.automationPaused).toBe(false);
    expect(conn.automationReason).toBeNull();
    await mgr._stop(id);
  });
});

describe("AccountManager: um ID de aparelho para o app", () => {
  it("unifica IDs antigos ao abrir, usa o do app nas contas novas e troca em todas de uma vez", async () => {
    const store = new Store(":memory:", plainBox);
    // instalação antiga: um ID por conta
    store.addAccount({ nick: "Ash", token: "tok_" + "a".repeat(20), device_id: "dev-aaaa-1111", enabled: false });
    store.addAccount({ nick: "Misty", token: "tok_" + "b".repeat(20), device_id: "dev-bbbb-2222", enabled: false });
    const mgr = new AccountManager(store, new Notifier(""), new DailyStats("", 0, "UTC"), { browser: null });
    await mgr.startAll();
    expect(store.listAccounts().map((r) => r.device_id)).toEqual(["dev-aaaa-1111", "dev-aaaa-1111"]);

    const id = mgr.add({ nick: "Brock", token: "tok_" + "c".repeat(20), device_id: "dev-cccc-3333", enabled: false });
    expect(store.getAccount(id)!.device_id).toBe("dev-aaaa-1111");

    await mgr.update(id, { device_id: "dev-novo-4444" });
    expect(new Set(store.listAccounts().map((r) => r.device_id))).toEqual(new Set(["dev-novo-4444"]));
  });
});

describe("AccountManager lembra a automação entre aberturas do app", () => {
  const newMgr = (store: InstanceType<typeof Store>) =>
    new AccountManager(store, new Notifier(""), new DailyStats("", 0, "UTC"), { browser: null });
  const reopen = async (mgr: InstanceType<typeof AccountManager>, store: InstanceType<typeof Store>, id: number) => {
    await mgr._stop(id); // fecha o app
    const next = newMgr(store);
    await next.startAll(); // abre de novo com o mesmo banco
    return next;
  };

  it("volta com o último ON/OFF escolhido; pausa por mexer na janela não conta", async () => {
    const store = new Store(":memory:", plainBox);
    let mgr = newMgr(store);
    const id = mgr.add({ nick: "Ash", token: "tok_" + "a".repeat(20), device_id: "dev-12345678", enabled: true, options: {} });
    expect(mgr.get(id)!.automationPaused).toBe(true); // conta nova: começa desligada

    mgr.get(id)!.setAutomationPaused(false, "manual"); // a pessoa liga
    mgr = await reopen(mgr, store, id);
    expect(mgr.get(id)!.automationPaused).toBe(false);

    mgr.get(id)!.setAutomationPaused(true, "user-input"); // pausa temporária por mexer na janela
    mgr = await reopen(mgr, store, id);
    expect(mgr.get(id)!.automationPaused).toBe(false);

    mgr.get(id)!.setAutomationPaused(true, "manual"); // a pessoa desliga
    mgr = await reopen(mgr, store, id);
    expect(mgr.get(id)!.automationPaused).toBe(true);
    expect(mgr.get(id)!.automationReason).toBe("manual");

    mgr.get(id)!.setAutomationPaused(false, "manual");
    await mgr.update(id, { token: "tok_" + "b".repeat(20) }, { resetAutomation: true }); // relogin desliga por segurança…
    mgr = await reopen(mgr, store, id);
    expect(mgr.get(id)!.automationPaused).toBe(true); // …e isso também fica salvo

    await mgr._stop(id);
  });
});

describe("Notifier gateways", () => {
  const TG = { telegramToken: "123456:ABCDEF1234567890abcdef", telegramChatId: "-100999" };

  it("keeps Discord embeds within the API limits (empty field values used to make the webhook answer 400)", () => {
    const e = discordSafeEmbed({
      title: "x".repeat(300),
      description: "",
      color: 1,
      fields: [
        { name: "Motivo", value: "", inline: false },
        { name: "", value: "ok", inline: true },
        ...Array.from({ length: 30 }, (_, i) => ({ name: `c${i}`, value: "v".repeat(2000), inline: true })),
      ],
      thumbnail: { url: "assets/sem-dominio.png" },
    });
    expect(e.title).toHaveLength(256);
    expect("description" in e).toBe(false);
    expect("thumbnail" in e).toBe(false);
    expect(e.fields[0].value).toBe("—");
    expect(e.fields[1].name).toBe("—");
    expect(e.fields.length).toBeLessThanOrEqual(25);
    for (const f of e.fields) expect(f.value.length).toBeLessThanOrEqual(1024);
    const total = e.title.length + e.fields.reduce((n: number, f: any) => n + f.name.length + f.value.length, 0);
    expect(total).toBeLessThanOrEqual(6000);
    expect(discordSafeEmbed({ title: "t", thumbnail: { url: "https://pokeidle.io/a b.png" } }).thumbnail.url)
      .toBe("https://pokeidle.io/a%20b.png");
  });

  it("clips long Telegram messages without leaving broken HTML", () => {
    const html = embedToTelegramHtml({ title: "T", description: "**" + "a".repeat(5000) + "**" });
    expect(html.length).toBeLessThanOrEqual(TELEGRAM_MAX_TEXT);
    expect((html.match(/<b>/g) ?? []).length).toBe((html.match(/<\/b>/g) ?? []).length);
  });

  it("delivers every message to Discord and Telegram at the same time, and a stuck Discord does not hold Telegram back", async () => {
    const n = new Notifier("https://discord.com/api/webhooks/1/x", TG);
    const discord: string[] = [];
    const telegram: string[] = [];
    let releaseDiscord!: () => void;
    const discordBlocked = new Promise<void>((r) => (releaseDiscord = r));
    n._postDiscord = async (embeds) => {
      await discordBlocked; // Discord em rate limit / lento
      discord.push(embeds[0]!.title);
      return true;
    };
    n._postTelegram = async (embeds) => {
      telegram.push(embeds[0]!.title);
      return true;
    };
    const ac = new AbortController();
    const running = n.run(ac.signal).catch(() => {});
    n.send("a", "1");
    n.send("b", "2");
    await vi.waitFor(() => expect(telegram).toEqual(["a", "b"]), { timeout: 3000 });
    expect(discord).toEqual([]);
    releaseDiscord();
    await vi.waitFor(() => expect(discord).toEqual(["a", "b"]), { timeout: 3000 });
    ac.abort();
    await running;
  });

  it("targets only skip when none of the requested gateways is configured", () => {
    const n = new Notifier("https://discord.com/api/webhooks/1/x"); // só Discord
    n.send("t", "x", GREEN, null, null, { targets: ["telegram"] });
    expect(n._queue.length).toBe(0);
    n.send("t", "x", GREEN, null, null, { targets: ["discord"] });
    expect(n._queue.length).toBe(1);
    // Destino desligado no painel continua fora da entrega comum, mas o teste do gateway (targets) passa.
    const off = new Notifier("https://discord.com/api/webhooks/1/x", { discordEnabled: false, ...TG });
    expect(off._gatewaysFor({ embeds: [] })).toEqual(["telegram"]);
    expect(off._gatewaysFor({ embeds: [], _targets: ["discord"] })).toEqual(["discord"]);
  });

  it("retries on 429 using retry_after and does not retry a 400", async () => {
    const hits: number[] = [];
    const replies = [
      [429, JSON.stringify({ retry_after: 0.01 })],
      [204, ""],
      [400, JSON.stringify({ message: "Invalid Form Body" })],
    ] as const;
    const server = http.createServer((req, res) => {
      let len = 0;
      req.on("data", (c) => (len += c.length));
      req.on("end", () => {
        hits.push(len);
        const [code, body] = replies[Math.min(hits.length - 1, replies.length - 1)]!;
        res.writeHead(code, { "content-type": "application/json" }).end(body);
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(server.address() as any).port}/hook`;
    try {
      const n = new Notifier(url);
      expect(await n._postDiscord([{ title: "oi", description: "", fields: [["a", "", true]] }])).toBe(true);
      expect(hits).toHaveLength(2);
      expect(await n._postDiscord([{ title: "oi" }])).toBe(false);
      expect(hits).toHaveLength(3);
      expect(hits.every((len) => len > 0)).toBe(true);
    } finally {
      server.close();
    }
  });
});
