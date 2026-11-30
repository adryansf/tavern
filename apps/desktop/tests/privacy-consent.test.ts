import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const captured: { event: string; properties: Record<string, unknown> }[] = [];
let beforeSend: ((e: any) => any) | null = null;
let version = "1.2.3";

vi.mock("electron", () => ({ app: { getVersion: () => version, isPackaged: true } }));
vi.mock("@sentry/electron/main", () => ({}));
vi.mock("posthog-node", () => ({
  PostHog: class {
    constructor(_key: string, opts: { beforeSend: (e: any) => any }) {
      beforeSend = opts.beforeSend;
    }
    enable = async () => undefined;
    disable = async () => undefined;
    capture(msg: { event: string; properties: Record<string, unknown> }) {
      const out = beforeSend!({ event: msg.event, properties: msg.properties });
      if (out) captured.push(out);
    }
  },
}));

let dir: string;
const prefsFile = () => join(dir, "privacy-telemetry.json");
const prefs = () => JSON.parse(readFileSync(prefsFile(), "utf8"));

async function load() {
  vi.resetModules();
  (globalThis as any).__TAVERN_POSTHOG_KEY__ = "phc_test";
  (globalThis as any).__TAVERN_POSTHOG_HOST__ = "https://us.i.posthog.com";
  (globalThis as any).__TAVERN_SENTRY_DSN__ = "";
  return import("../src/privacy-telemetry.ts");
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tavern-privacy-"));
  captured.length = 0;
  version = "1.2.3";
});
afterEach(() => {
  delete (globalThis as any).__TAVERN_POSTHOG_KEY__;
  delete (globalThis as any).__TAVERN_POSTHOG_HOST__;
  delete (globalThis as any).__TAVERN_SENTRY_DSN__;
});

/** Grava preferências com a impressão digital da configuração atual (obtida de uma gravação real). */
async function seed(extra: Record<string, unknown>) {
  const { PrivacyTelemetry } = await load();
  const t = new PrivacyTelemetry(dir);
  await t.updateChoices({ analytics: false, diagnostics: false });
  writeFileSync(prefsFile(), JSON.stringify({ ...prefs(), ...extra }));
}

describe("consent version", () => {
  it("asks again whoever had allowed analytics under the narrower v1 collection", async () => {
    await seed({ consentVersion: 1, analytics: true, updatedAt: "2026-11-01T00:00:00Z", installationId: "inst-1" });
    const { PrivacyTelemetry } = await load();
    const t = new PrivacyTelemetry(dir);
    await t.start();
    expect(t.state().choices.analytics).toBe(false);
    expect(t.state().consentUpdatedAt).toBeNull(); // o convite reaparece
    expect(captured).toEqual([]);
  });

  it("keeps a v1 refusal (no re-asking)", async () => {
    await seed({ consentVersion: 1, analytics: false, updatedAt: "2026-11-01T00:00:00Z" });
    const { PrivacyTelemetry } = await load();
    const t = new PrivacyTelemetry(dir);
    expect(t.state().consentUpdatedAt).toBe("2026-11-01T00:00:00Z");
  });
});

describe("usage events with consent", () => {
  it("sends allowed UI events once, never without consent", async () => {
    const { PrivacyTelemetry } = await load();
    const t = new PrivacyTelemetry(dir);
    t.track({ event: "tavern_section_viewed", section: "mapa" });
    expect(captured).toEqual([]);

    await t.updateChoices({ analytics: true, diagnostics: false });
    captured.length = 0;
    t.track({ event: "tavern_section_viewed", section: "mapa" });
    t.track({ event: "tavern_section_viewed", section: "mapa" });
    t.track({ event: "tavern_section_viewed", section: "mercado" });
    t.track({ event: "tavern_usage_summary", accounts: 3, browserGames: 1 });
    t.track({ event: "tavern_usage_summary", accounts: 4, browserGames: 1 }); // mesmo dia
    t.track({ event: "tavern_onboarding_closed", step: 3 });
    t.track({ event: "tavern_onboarding_closed", step: 3 });
    t.track({ event: "tavern_bogus", nick: "Ash" });
    expect(captured.map((e) => [e.event, e.properties.section ?? e.properties.accounts ?? e.properties.step])).toEqual([
      ["tavern_section_viewed", "mapa"],
      ["tavern_section_viewed", "mercado"],
      ["tavern_usage_summary", "2-5"],
      ["tavern_onboarding_closed", 3],
    ]);

    await t.updateChoices({ analytics: false, diagnostics: false });
    t.track({ event: "tavern_section_viewed", section: "pvp" });
    expect(captured).toHaveLength(4);
  });

  it("reports the previous session length and the update on the next start", async () => {
    let mod = await load();
    let t = new mod.PrivacyTelemetry(dir);
    await t.updateChoices({ analytics: true, diagnostics: false });
    t.recordQuit();
    expect(typeof prefs().pendingSessionMs).toBe("number");

    version = "1.3.0";
    captured.length = 0;
    mod = await load();
    t = new mod.PrivacyTelemetry(dir);
    await t.start();
    const names = captured.map((e) => e.event);
    expect(names).toContain("tavern_session_ended");
    expect(captured.find((e) => e.event === "tavern_session_ended")!.properties.duration).toBe("<5m");
    expect(captured.find((e) => e.event === "tavern_app_updated")!.properties).toMatchObject({ previous_version: "1.2.3", app_version: "1.3.0" });
    expect(prefs().pendingSessionMs).toBeNull();
  });

  it("drops the stored session length without sending when consent was revoked", async () => {
    const { PrivacyTelemetry } = await load();
    const t = new PrivacyTelemetry(dir);
    await t.updateChoices({ analytics: true, diagnostics: false });
    t.recordQuit();
    writeFileSync(prefsFile(), JSON.stringify({ ...prefs(), analytics: false }));
    captured.length = 0;
    const again = new (await load()).PrivacyTelemetry(dir);
    await again.start();
    expect(captured).toEqual([]);
    expect(prefs().pendingSessionMs).toBeNull();
  });
});
