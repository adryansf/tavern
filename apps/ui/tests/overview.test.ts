import { describe, expect, it } from "vitest";
import { classifyCoreAccount, countCore, countTabs, overviewTotals, statusKey } from "@/lib/overview";

describe("regras de contagem da visão geral", () => {
  it("statusKey segue a derivação do StatusPill", () => {
    expect(statusKey("offline", false, "CONNECTING")).toBe("connecting");
    expect(statusKey("offline", true, "CONNECTING")).toBe("paused_manual");
    expect(statusKey("online", false, "PAUSED_MANUAL")).toBe("paused_manual");
    expect(statusKey("blocked")).toBe("blocked");
  });
  it("classifyCoreAccount", () => {
    expect(classifyCoreAccount({ status: "offline", paused: true })).toBe("paused");
    expect(classifyCoreAccount({ status: "offline", state: "CONNECTING" })).toBe("open");
    expect(classifyCoreAccount({ status: "paused_cooldown" })).toBe("open");
    expect(classifyCoreAccount({ status: "online" })).toBe("open");
    expect(classifyCoreAccount({ status: "blocked" })).toBe("action");
    expect(classifyCoreAccount({ status: "offline" })).toBe("action");
    expect(
      classifyCoreAccount({ status: "offline", control: { mode: "browser", paused: false, reason: null, browserOpen: false } }),
    ).toBe("not-opened");
  });
  it("countCore", () => {
    const accs = [{ status: "online" }, { status: "blocked" }, { status: "offline", paused: true }, { status: "offline", control: { mode: "browser", paused: false, reason: null, browserOpen: false } }] as never[];
    expect(countCore(accs)).toEqual({ open: 1, total: 4, action: 1 });
  });
  it("countTabs e totais", () => {
    expect(countTabs([{ problem: null }, { problem: "crashed" }])).toEqual({ open: 1, total: 2, action: 1 });
    expect(overviewTotals([{ open: 3, total: 4, action: 1 }, { open: 0, total: 2, action: 2 }, { open: 2, total: 2, action: 0 }])).toEqual({
      activeGames: 2,
      openAccounts: 5,
      actionAccounts: 3,
    });
  });
});
