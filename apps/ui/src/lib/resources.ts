import { useSyncExternalStore } from "react";
import { isDesktop, type ResourceSnapshot } from "@/lib/transport";
import { fmtDec, fmtInt } from "@/lib/utils";

export const cpuLabel = (value: number) => `${fmtDec(value, value < 10 ? 1 : 0)}%`;
export const memoryLabel = (value: number) => (value >= 1024 ? `${fmtDec(value / 1024, 1)} GB` : `${fmtInt(value)} MB`);

let snapshot: ResourceSnapshot | null = null;
const listeners = new Set<() => void>();
let started = false;
function emit() {
  listeners.forEach((listener) => listener());
}

export function startResourceMonitor() {
  const bridge = window.tavern?.resources;
  if (!bridge || started) return;
  started = true;
  bridge.onChange((next) => {
    snapshot = next;
    emit();
  });
  void bridge.get().then((next) => {
    if (next) {
      snapshot = next;
      emit();
    }
  }).catch(() => {});
}

export function publishResourceAccounts(accounts: Array<{ accountId: string; nick: string; mode: "direct" | "browser" }>) {
  if (isDesktop()) window.tavern?.resources?.setAccounts(accounts);
}

export function useResourceSnapshot(): ResourceSnapshot | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
  );
}
