import type { AccountSnapshot } from "@/lib/types";
import { msgs, tr } from "@/lib/i18n";

const m = msgs({
  conectando: { pt: "Conectando…", en: "Connecting…", es: "Conectando…" },
  entrando: { pt: "Entrando no jogo…", en: "Signing in to the game…", es: "Entrando al juego…" },
  reconectando: { pt: "Reconectando…", en: "Reconnecting…", es: "Reconectando…" },
});

/**
 * Fase de conexão de uma conta que ainda não está online (null quando não está carregando: online, pausada ou bloqueada).
 * O núcleo manda `status: "offline"` para CONNECTING / AUTHENTICATING / DISCONNECTED (esperando para reconectar).
 */
export function connectPhase(acc: Pick<AccountSnapshot, "status" | "state" | "paused" | "blocked"> | null | undefined): string | null {
  if (!acc || acc.status !== "offline" || acc.paused || acc.blocked) return null;
  if (acc.state === "CONNECTING") return tr(m.conectando);
  if (acc.state === "AUTHENTICATING") return tr(m.entrando);
  return tr(m.reconectando);
}

/** Sem dado nenhum ainda (nem ao vivo nem salvo): mostrar esqueleto em vez de zeros. */
export const hasNoData = (acc: Pick<AccountSnapshot, "level" | "stale"> | null | undefined) => !!acc && !acc.stale && !(acc.level > 0);
