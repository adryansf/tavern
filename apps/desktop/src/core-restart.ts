/**
 * Quando reiniciar o core depois que ele cai.
 *
 * Um core que cai logo ao iniciar (ex.: arquivo de dados ilegível) cairia de novo a cada tentativa: com espera fixa
 * de 1 s isso vira um laço infinito, com um relatório de erro por segundo. A espera dobra a cada queda seguida
 * (1 s, 2 s, 4 s... até 1 min) e volta ao começo quando o core fica de pé por um tempo.
 */
export const RESTART_BASE_MS = 1000;
export const RESTART_MAX_MS = 60_000;
/** Um core que ficou de pé por pelo menos isto é considerado saudável: a próxima queda recomeça a contagem. */
export const HEALTHY_UPTIME_MS = 60_000;

export class RestartBackoff {
  private startedAt = 0;
  /** Quedas seguidas (sem um período saudável entre elas). */
  streak = 0;

  started(now = Date.now()): void {
    this.startedAt = now;
  }

  /** Registra a queda. `report`: só a primeira queda de uma sequência vai para o relatório de erros. */
  exited(now = Date.now()): { delayMs: number; report: boolean } {
    this.streak = now - this.startedAt >= HEALTHY_UPTIME_MS ? 1 : this.streak + 1;
    const delayMs = Math.min(RESTART_MAX_MS, RESTART_BASE_MS * 2 ** Math.min(this.streak - 1, 16));
    return { delayMs, report: this.streak === 1 };
  }
}
