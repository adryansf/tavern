import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: { getVersion: () => "1.2.3", isPackaged: true } }));
vi.mock("@sentry/electron/main", () => ({}));
vi.mock("posthog-node", () => ({ PostHog: class {} }));

describe("scrubSentryEvent", () => {
  it("removes the computer name, messages, local paths and anything that can identify the person", async () => {
    const { scrubSentryEvent } = await import("../src/privacy-telemetry.ts");
    const out = scrubSentryEvent({
      server_name: "notebook-da-maria",
      message: "token=abc",
      extra: { nick: "Ash" },
      modules: { "@tavern/core": "1.0.0" },
      threads: { values: [{ stacktrace: { frames: [{ filename: "/home/maria/x.js" }] } }] },
      user: { id: "inst-1", ip_address: "1.2.3.4", email: "a@b.c" },
      breadcrumbs: [{ message: "clicou" }],
      exception: {
        values: [
          {
            type: "TypeError",
            value: "Cannot read 'token' of undefined (nick Ash)",
            mechanism: { type: "onuncaughtexception", handled: false, data: { path: "/home/maria" } },
            stacktrace: {
              frames: [
                { filename: "/home/maria/.local/Tavern/resources/app.asar/main.cjs", abs_path: "/home/maria/x", module: "maria.x", function: "boom", vars: { a: 1 } },
                { filename: "C:\\Users\\Maria\\AppData\\Local\\Tavern\\app.asar\\core-host.cjs", function: "run" },
              ],
            },
          },
        ],
      },
      debug_meta: { images: [{ type: "sourcemap", code_file: "/home/maria/app.asar/main.cjs", debug_id: "x" }] },
    }) as Record<string, any>;

    const text = JSON.stringify(out);
    expect(text).not.toMatch(/maria|Maria|notebook|token|Ash|1\.2\.3\.4|a@b\.c|clicou/);
    expect(out.server_name).toBeUndefined();
    expect(out.user).toEqual({ id: "inst-1" });
    const ex = out.exception.values[0];
    expect(ex.value).toBe("TypeError");
    expect(ex.mechanism).toEqual({ type: "onuncaughtexception", handled: false });
    expect(ex.stacktrace.frames.map((f: any) => [f.filename, f.function])).toEqual([
      ["app.asar/main.cjs", "boom"],
      ["app.asar/core-host.cjs", "run"],
    ]);
    expect(out.debug_meta.images[0].code_file).toBe("app.asar/main.cjs");
  });
});

describe("allow-listed usage events", () => {
  it("reduces counts and durations to ranges", async () => {
    const { countBucket, durationBucket } = await import("../src/privacy-telemetry.ts");
    expect([0, 1, 2, 5, 6, 10, 11, 300].map(countBucket)).toEqual(["0", "1", "2-5", "2-5", "6-10", "6-10", "11+", "11+"]);
    expect([-1, 1.5, NaN, "3"].map(countBucket)).toEqual([null, null, null, null]);
    const min = 60_000;
    expect([0, 4 * min, 5 * min, 119 * min, 2 * 60 * min, 9 * 60 * min].map(durationBucket)).toEqual(["<5m", "<5m", "5-30m", "30m-2h", "2-8h", "8h+"]);
    expect(durationBucket(-5)).toBeNull();
  });

  it("accepts only known UI events and strips everything else", async () => {
    const { sanitizeUsageEvent } = await import("../src/privacy-telemetry.ts");
    expect(sanitizeUsageEvent({ event: "tavern_section_viewed", section: "mapa", nick: "Ash" })).toEqual({
      event: "tavern_section_viewed",
      properties: { section: "mapa" },
    });
    expect(sanitizeUsageEvent({ event: "tavern_section_viewed", section: "https://jogo.example/conta/ash" })).toBeNull();
    expect(sanitizeUsageEvent({ event: "tavern_onboarding_closed", step: 2 })).toEqual({ event: "tavern_onboarding_closed", properties: { step: 2 } });
    expect(sanitizeUsageEvent({ event: "tavern_onboarding_closed", step: 9 })).toBeNull();
    expect(sanitizeUsageEvent({ event: "tavern_usage_summary", accounts: 7, browserGames: 0 })).toEqual({
      event: "tavern_usage_summary",
      properties: { accounts: "6-10", browser_games: "0" },
    });
    expect(sanitizeUsageEvent({ event: "tavern_app_updated", previous_version: "1.0.0" })).toBeNull(); // só o processo principal
    expect(sanitizeUsageEvent({ event: "$identify", email: "a@b.c" })).toBeNull();
    expect(sanitizeUsageEvent("tavern_section_viewed")).toBeNull();
  });

  it("final filter drops unknown events and unknown properties", async () => {
    const { allowListedEvent } = await import("../src/privacy-telemetry.ts");
    expect(allowListedEvent({ event: "$autocapture", properties: {} }, "1.2.3")).toBeNull();
    const out = allowListedEvent(
      { event: "tavern_section_viewed", properties: { section: "mapa", $current_url: "file:///home/maria", nick: "Ash", $ip: "1.2.3.4" } },
      "1.2.3",
    );
    expect(out?.properties).toEqual({
      section: "mapa",
      app_version: "1.2.3",
      platform: process.platform,
      architecture: process.arch,
      $geoip_disable: true,
    });
  });
});
