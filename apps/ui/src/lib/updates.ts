/**
 * Atualização do app (só no desktop): um único estado para a tela de configurações e o aviso de "pronto para instalar".
 * Quem procura, baixa e instala é o processo principal (apps/desktop/src/updater.ts); aqui só se mostra e se pede.
 */
import { useSyncExternalStore } from "react";
import type { UpdateState } from "@/lib/transport";

let state: UpdateState | null = null;
let started = false;
const listeners = new Set<() => void>();
const bridge = () => (typeof window !== "undefined" ? window.tavern?.updates : undefined);

function set(next: UpdateState | null) {
  if (!next || typeof next !== "object") return;
  state = next;
  for (const l of listeners) l();
}

/** Liga a escuta do estado (uma vez). Fora do desktop não faz nada. */
export function startUpdates() {
  const b = bridge();
  if (!b || started) return;
  started = true;
  b.onChange(set);
  void b.get().then(set).catch(() => {});
}

export function useUpdates(): UpdateState | null {
  startUpdates();
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** As ações devolvem o estado novo quando o processo principal responde; erros viram estado, nunca exceção. */
export const updates = {
  check: async (): Promise<void> => {
    await bridge()?.check().then(set).catch(() => {});
  },
  install: async (): Promise<void> => {
    await bridge()?.install().catch(() => {});
  },
  download: async (): Promise<void> => {
    await bridge()?.download().catch(() => {});
  },
  setPrefs: async (patch: { autoCheck?: boolean; beta?: boolean }): Promise<void> => {
    await bridge()?.setPrefs(patch).then(set).catch(() => {});
  },
};
