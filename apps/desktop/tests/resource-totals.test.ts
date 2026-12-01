import { describe, expect, it } from "vitest";
import { sumAppMetrics } from "../src/resource-totals.ts";

describe("sumAppMetrics", () => {
  it("soma todos os processos do app (núcleo incluso, uma vez)", () => {
    const m = (cpu: number, kb: number) => ({ cpu: { percentCPUUsage: cpu }, memory: { workingSetSize: kb } });
    expect(sumAppMetrics([m(1.5, 102400), m(10, 204800), m(0.5, 51200)])).toEqual({ cpuPercent: 12, memoryMb: 350 });
    expect(sumAppMetrics([])).toEqual({ cpuPercent: 0, memoryMb: 0 });
  });
});
