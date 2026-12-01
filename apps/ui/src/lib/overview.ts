import type { AccountSnapshot, AccountStatus } from "@/lib/types";
import type { OtherTabInfo } from "@/lib/transport";

export type StatusPillStatus = AccountStatus | "paused_manual" | "connecting";

/** Estado exibido de uma conta: conectando → pausada pela pessoa → status do núcleo. */
export function statusKey(status: StatusPillStatus, paused?: boolean, state?: string): StatusPillStatus {
  const isConnecting =
    status === "connecting" ||
    (status === "offline" && !paused && (state === "CONNECTING" || state === "AUTHENTICATING" || state === "STARTING"));
  if (isConnecting) return "connecting";
  if (status === "paused_manual" || paused || state === "PAUSED_MANUAL") return "paused_manual";
  return status;
}

export type AccountKind = "open" | "action" | "paused" | "not-opened";

export function classifyCoreAccount(a: Pick<AccountSnapshot, "status" | "paused" | "state" | "control">): AccountKind {
  if (a.control?.mode === "browser" && !a.control.browserOpen) return "not-opened";
  switch (statusKey(a.status, a.paused, a.state)) {
    case "online":
    case "connecting":
    case "paused_cooldown":
      return "open";
    case "paused_manual":
      return "paused";
    default:
      return "action";
  }
}

export interface GameCount {
  open: number;
  total: number;
  action: number;
}

export function countCore(accounts: AccountSnapshot[]): GameCount {
  const count: GameCount = { open: 0, total: accounts.length, action: 0 };
  for (const a of accounts) {
    const kind = classifyCoreAccount(a);
    if (kind === "open") count.open++;
    else if (kind === "action") count.action++;
  }
  return count;
}

export function countTabs(tabs: Pick<OtherTabInfo, "problem">[]): GameCount {
  const action = tabs.filter((t) => t.problem).length;
  return { open: tabs.length - action, total: tabs.length, action };
}

export function overviewTotals(games: GameCount[]): { activeGames: number; openAccounts: number; actionAccounts: number } {
  return {
    activeGames: games.filter((g) => g.open > 0).length,
    openAccounts: games.reduce((n, g) => n + g.open, 0),
    actionAccounts: games.reduce((n, g) => n + g.action, 0),
  };
}
