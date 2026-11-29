/**
 * Captura automática (ball.throw), baseada exclusivamente em spec do protocolo.
 *
 * Regras da spec aplicadas aqui:
 *   - Após `batalha.ev[].k == "morte"` com `quem == "selvagem"`, o cadáver fica capturável por ~30s (CORPSE_WINDOW_S).
 *   - Cada `slot` permite só UMA tentativa de `ball.throw`; o resultado `k == "bola"` (sucesso ou falha) encerra a oportunidade.
 *   - Cooldown mínimo confirmado entre lançamentos: 1200ms (aplicamos margem extra, BALL_THROW_COOLDOWN_S).
 *   - Vários cadáveres válidos: prioridade FIFO (mais antigo primeiro).
 *   - `k == "fugiu"` é só informativo.
 */
import { createLogger, monotonic, sleep, sorted, type Dict, type FrameSink } from "@tavern/core";
import * as config from "./config.ts";

const log = createLogger("balls");

export interface BallManagerOptions {
  enabled?: boolean;
  isAutomationPaused?: () => boolean;
}

export class BallManager {
  accountName: string;
  estado: Dict;
  ballPriority: readonly number[];
  enabled: boolean;
  isAutomationPaused: () => boolean;
  _ws: FrameSink | null = null;
  _corpses: Map<number, number> = new Map(); // slot -> deadline (monotonic())
  _pending: Set<number> = new Set(); // slots com ball.throw em voo
  _lastThrowAt = 0.0;
  caught = 0;
  failed = 0;

  constructor(
    accountName: string,
    estado: Dict,
    ballPriority: readonly number[],
    enabledOrOpts: boolean | BallManagerOptions = true,
  ) {
    this.accountName = accountName;
    this.estado = estado;
    this.ballPriority = ballPriority;
    if (typeof enabledOrOpts === "boolean") {
      this.enabled = enabledOrOpts;
      this.isAutomationPaused = () => false;
    } else {
      this.enabled = Boolean(enabledOrOpts.enabled ?? true);
      this.isAutomationPaused = enabledOrOpts.isAutomationPaused ?? (() => false);
    }
  }

  /** Associa a conexão WebSocket ativa (chamar a cada reconexão). */
  bind(ws: FrameSink): void {
    this._ws = ws;
    this._corpses.clear();
    this._pending.clear();
  }

  // ------------------------------------------------------------ frames
  handleFrame(msg: Dict): void {
    if (msg.t !== "batalha") return;
    for (const ev of msg.ev ?? []) {
      const k = ev.k;
      if (k === "morte" && ev.quem === "selvagem") {
        const slot = ev.slot;
        if (slot !== null && slot !== undefined) {
          this._corpses.set(slot, monotonic() + config.CORPSE_WINDOW_S);
        }
      } else if (k === "bola") {
        this._onBolaResult(ev);
      } else if (k === "fugiu") {
        log.info(`[${this.accountName}] ${ev.nome} fugiu (lvl ${ev.level})`);
      }
    }
  }

  _onBolaResult(ev: Dict): void {
    const slot = ev.slot;
    this._pending.delete(slot);
    this._corpses.delete(slot); // resultado (sucesso ou falha) encerra a oportunidade
    const pct = ((ev.chance || 0) * 100).toFixed(1);
    if (ev.sucesso) {
      this.caught += 1;
      log.info(
        `[${this.accountName}] CAPTURADO slot=${slot} ballId=${ev.ballId} shiny=${ev.shiny} chance=${pct}%`,
      );
    } else {
      this.failed += 1;
      log.info(`[${this.accountName}] falhou slot=${slot} ballId=${ev.ballId} chance=${pct}%`);
    }
  }

  // ----------------------------------------------------------- escolha
  /**
   * A bola que o jogo reporta como equipada (`estado.automation.ballIds` — mesmo campo usado pela
   * reposição automática em shop.ts e exibido no dashboard como "Bola equipada"), desde que haja
   * estoque; cai para a prioridade local configurada só se nenhuma bola da automação tiver estoque.
   */
  _pickBall(): number | null {
    const balls: Dict = this.estado.balls ?? {};
    const autoIds: number[] = this.estado.automation?.ballIds ?? [];
    for (const bid of autoIds) {
      if ((balls[String(bid)] ?? 0) > 0) return bid;
    }
    for (const bid of this.ballPriority) {
      if ((balls[String(bid)] ?? 0) > 0) return bid;
    }
    return null;
  }

  // ------------------------------------------------------------- loop
  /** Roda enquanto a conta estiver ONLINE; lança bolas respeitando cooldown global e janela de captura, com prioridade FIFO. */
  async runForever(signal?: AbortSignal): Promise<void> {
    while (!signal?.aborted) {
      await this._tick();
      await sleep(0.2, signal);
    }
  }

  async _tick(): Promise<void> {
    const tNow = monotonic();
    for (const [slot, deadline] of [...this._corpses.entries()]) {
      if (tNow > deadline) {
        this._corpses.delete(slot); // janela de 30s expirou sem tentativa
      }
    }

    if (!this.enabled || this._ws === null || this.isAutomationPaused()) {
      return;
    }

    if (this._lastThrowAt > 0 && tNow - this._lastThrowAt < config.BALL_THROW_COOLDOWN_S) {
      return;
    }

    // FIFO: cadáver com deadline mais próxima é o mais antigo.
    for (const [slot] of sorted(this._corpses.entries(), (kv) => kv[1])) {
      if (this._pending.has(slot)) continue;
      const ballId = this._pickBall();
      if (ballId === null) {
        return; // sem bolas em estoque; tenta de novo no próximo tick
      }
      await this._throw(slot, ballId);
      return;
    }
  }

  async _throw(slot: number, ballId: number): Promise<void> {
    this._pending.add(slot);
    this._lastThrowAt = monotonic();
    await this._ws!.send(JSON.stringify({ t: "ball.throw", ballId, slot }));
    log.info(`[${this.accountName}] ball.throw ballId=${ballId} slot=${slot}`);
  }
}
