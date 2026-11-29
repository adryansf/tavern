/**
 * Testes do PvpManager (inclui o bloqueio pela automação).
 */
import { describe, expect, it } from "vitest";
import { monotonic, sleep, type Dict, type FrameSink } from "@tavern/core";
import { PvpManager } from "../src/pvp.ts";

const INFO: Dict = {
  t: "pvp",
  rank: {
    pontos: 745,
    pico: 745,
    vitorias: 20,
    derrotas: 18,
    partidas: 38,
    tierId: "ouro",
    divisaoNum: "II",
    de: 700,
    ate: 800,
    progresso: 0.45,
  },
  posicao: null,
  totalClassificados: 13509,
  time: [11, 12, 13],
  historico: [{ id: 5, oponente: "Rival", delta: 10, venci: true, criadoEm: "2026-11-14T19:33:33Z" }],
  fila: { na: false, desde: 0, tamanho: 6386, cooldownMs: 0 },
  regras: { nivelMin: 150, posicionamento: 5, entrePartidasMs: 20000 },
};

class FakeWS implements FrameSink {
  sent: Dict[] = [];
  onSend: ((frame: Dict) => void) | null = null;

  async send(raw: string): Promise<void> {
    const frame = JSON.parse(raw);
    this.sent.push(frame);
    this.onSend?.(frame);
  }
}

function make(opts?: { auto?: boolean; ws?: FakeWS; level?: number; isAutomationPaused?: () => boolean }) {
  const ws = opts?.ws ?? new FakeWS();
  const pv = new PvpManager(
    "ACC1:Ash",
    { level: opts?.level ?? 300 },
    { auto: opts?.auto ?? true, isAutomationPaused: opts?.isAutomationPaused },
  );
  pv.bind(ws);
  pv.handleFrame(INFO);
  return { pv, ws };
}

describe("PvpManager — frames", () => {
  it("info frame fills rank, team, rules, and history", () => {
    const { pv } = make();
    expect(pv.rank?.tierId).toBe("ouro");
    expect(pv.team).toEqual([11, 12, 13]);
    expect(pv.levelMin).toBe(150);
    expect(pv.queue.tamanho).toBe(6386);
    expect(pv.history[0]?.id).toBe(5);
  });

  it("welcome snapshot is the starting point", () => {
    const pv = new PvpManager("a", {
      pvp: { tierId: "bronze", pontos: 0 },
      pvpTime: [1, 2],
      automation: { pvpAutoFila: true },
    });
    pv.loadFromEstado();
    expect(pv.rank?.tierId).toBe("bronze");
    expect(pv.team).toEqual([1, 2]);
    expect(pv.nativeAuto).toBe(true);
  });

  it("match result updates rank, counters, and waits between matches", async () => {
    const { pv, ws } = make();
    pv.handleFrame({
      t: "pvp",
      partida: { id: 77, venci: true, delta: 11, pontos: 756, oponente: { nick: "Misty" } },
    });
    await sleep(0.05);
    expect(pv.rank?.pontos).toBe(756);
    expect(pv.rank?.partidas).toBe(39);
    expect(pv.rank?.vitorias).toBe(21);
    expect([pv.wins, pv.losses, pv.delta]).toEqual([1, 0, 11]);
    expect(pv.matches[0]?.opponent).toBe("Misty");
    expect(pv.waitMs()).toBeGreaterThan(19_000);
    expect(pv.waitMs()).toBeLessThanOrEqual(20_000);
    expect(ws.sent).toContainEqual({ t: "pvp.partida.vista", id: 77 });
    expect(ws.sent).toContainEqual({ t: "pvp.info", semLadder: 1 });
  });

  it("refusal backs off and uses the time the game gives", () => {
    const { pv } = make();
    pv.handleFrame({ t: "pvp", filaRecusa: { msg: "Aguarde", restaMs: 8000 } });
    expect(pv.waitMs()).toBeGreaterThan(7_000);
    expect(pv.waitMs()).toBeLessThanOrEqual(8_500);
    expect(pv.refusal?.msg).toBe("Aguarde");

    const { pv: pv2 } = make();
    pv2.handleFrame({ t: "pvp", filaRecusa: { msg: "Sem equipe" } });
    const first = pv2.waitMs();
    pv2.waitUntil = 0;
    pv2.handleFrame({ t: "pvp", filaRecusa: { msg: "Sem equipe" } });
    expect(pv2.waitMs()).toBeGreaterThan(first);
  });

  it("queue confirmation clears the pending state", () => {
    const { pv } = make();
    pv._pendingEnter = true;
    pv.handleFrame({ t: "pvp", fila: { na: true, desde: 123 } });
    expect(pv.queue.na).toBe(true);
    expect(pv._pendingEnter).toBe(false);
  });

  it("final position and cut come from the info frame", () => {
    const { pv } = make();
    pv.handleFrame({ t: "pvp", posicaoFinal: 9618, corteFinal: 7341 });
    expect(pv.finalPosition).toBe(9618);
    expect(pv.finalCut).toBe(7341);
    expect(pv.rankAt).toBeGreaterThan(0);
  });
});

describe("PvpManager — fila automática & comandos", () => {
  it("auto enters the queue when ready and waits for confirmation", async () => {
    const { pv, ws } = make();
    await pv._tick(300);
    expect(ws.sent.at(-1)).toEqual({ t: "pvp.fila.entrar" });
    await pv._tick(300);
    expect(ws.sent.filter((f) => f.t === "pvp.fila.entrar")).toEqual([{ t: "pvp.fila.entrar" }]);
  });

  it.each(["off", "native", "in_queue", "waiting", "no_team", "low_level", "paused"])(
    "auto stays quiet when %s",
    async (setup) => {
      const { pv, ws } = make({
        auto: setup !== "off",
        isAutomationPaused: () => setup === "paused",
      });
      let level = 300;
      if (setup === "native") pv.nativeAuto = true;
      else if (setup === "in_queue") pv.queue.na = true;
      else if (setup === "waiting") pv.waitUntil = monotonic() + 30;
      else if (setup === "no_team") pv.team = [];
      else if (setup === "low_level") level = 100;
      pv.lastInfo = monotonic();
      await pv._tick(level);
      expect(ws.sent.filter((f) => f.t === "pvp.fila.entrar")).toEqual([]);
    },
  );

  it("manual enter works even when automation is paused and reports blockers", async () => {
    const { pv, ws } = make({ isAutomationPaused: () => true });
    expect(await pv.enter(300)).toBeNull();
    expect(ws.sent.at(-1)).toEqual({ t: "pvp.fila.entrar" });
    await pv.leave();
    expect(ws.sent.at(-1)).toEqual({ t: "pvp.fila.sair" });

    expect(await pv.enter(100)).toBe("level");
    pv.team = [];
    expect(await pv.enter(300)).toBe("team");
    pv.unbind();
    expect(await pv.enter(300)).toBe("offline");
  });

  it("saveTeam waits for confirmation or reports refusal", async () => {
    const { pv, ws } = make();
    ws.onSend = (f) => {
      if (f.t === "pvp.time.salvar") {
        pv.handleFrame({ t: "pvp", timeSalvo: [11, 12], casasSalvas: { "11": 2, "12": 3 } });
      }
    };
    expect(await pv.saveTeam([11, 12], { "11": 2, "12": 3 })).toBeNull();
    expect(pv.team).toEqual([11, 12]);
    expect(pv.houses).toEqual({ "11": 2, "12": 3 });

    ws.onSend = (f) => {
      if (f.t === "pvp.time.salvar") {
        pv.handleFrame({ t: "pvp", recusa: { msg: "Nível baixo demais." } });
      }
    };
    expect(await pv.saveTeam([11], { "11": 2 })).toBe("Nível baixo demais.");
  });
});
