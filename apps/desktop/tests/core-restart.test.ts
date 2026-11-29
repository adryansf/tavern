import { describe, expect, it } from "vitest";
import { RESTART_MAX_MS, RestartBackoff } from "../src/core-restart.ts";

describe("RestartBackoff", () => {
  it("doubles the wait for a core that keeps crashing at startup and reports only the first crash", () => {
    const b = new RestartBackoff();
    let t = 0;
    const delays: number[] = [];
    const reports: boolean[] = [];
    for (let i = 0; i < 9; i++) {
      b.started(t);
      t += 200; // cai logo depois de abrir
      const r = b.exited(t);
      delays.push(r.delayMs);
      reports.push(r.report);
      t += r.delayMs;
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 32000, RESTART_MAX_MS, RESTART_MAX_MS, RESTART_MAX_MS]);
    expect(reports).toEqual([true, false, false, false, false, false, false, false, false]);
  });

  it("starts over after the core stayed up for a while", () => {
    const b = new RestartBackoff();
    b.started(0);
    b.exited(100);
    b.started(2000);
    b.exited(2100);
    b.started(10_000);
    expect(b.exited(10_000 + 120_000)).toEqual({ delayMs: 1000, report: true });
  });
});
