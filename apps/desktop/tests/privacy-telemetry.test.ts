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
