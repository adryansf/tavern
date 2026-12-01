export type AppMetric = { cpu: { percentCPUUsage: number }; memory: { workingSetSize: number } };

/** Soma CPU e RAM de todos os processos do app (workingSetSize vem em KB). */
export function sumAppMetrics(metrics: ReadonlyArray<AppMetric>): { cpuPercent: number; memoryMb: number } {
  let cpuPercent = 0;
  let memoryKb = 0;
  for (const m of metrics) {
    cpuPercent += m.cpu.percentCPUUsage;
    memoryKb += m.memory.workingSetSize;
  }
  return { cpuPercent, memoryMb: memoryKb / 1024 };
}
