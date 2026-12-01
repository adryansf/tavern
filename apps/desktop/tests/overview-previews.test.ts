import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureThumbnail, OverviewPreviews, type OverviewPreviewsPayload } from "../src/overview-previews.ts";

const payload: OverviewPreviewsPayload = { pokeidle: { a: "data:x" }, games: {} };

describe("captureThumbnail", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("capturePage que nunca resolve vira null após 5 s", async () => {
    const wc = { isDestroyed: () => false, capturePage: () => new Promise<never>(() => {}) };
    const r = captureThumbnail(wc);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(r).resolves.toBeNull();
  });
});

describe("OverviewPreviews", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("nunca captura sem watch(true)", async () => {
    const capture = vi.fn(async () => payload);
    new OverviewPreviews({ capture, send: vi.fn() });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(capture).not.toHaveBeenCalled();
  });

  it("watch(true) captura já e a cada 10 s", async () => {
    const capture = vi.fn(async () => payload);
    const send = vi.fn();
    const p = new OverviewPreviews({ capture, send });
    p.watch(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(payload);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(capture).toHaveBeenCalledTimes(2);
    p.stop();
  });

  it("captura lenta não sobrepõe outra", async () => {
    let resolve!: (v: OverviewPreviewsPayload) => void;
    const capture = vi.fn(() => new Promise<OverviewPreviewsPayload>((r) => { resolve = r; }));
    const p = new OverviewPreviews({ capture, send: vi.fn() });
    p.watch(true);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(capture).toHaveBeenCalledTimes(1);
    resolve(payload);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(capture).toHaveBeenCalledTimes(2);
    p.stop();
  });

  it("watch(false) para; watch(true) duplo não cria dois timers", async () => {
    const capture = vi.fn(async () => payload);
    const p = new OverviewPreviews({ capture, send: vi.fn() });
    p.watch(true);
    p.watch(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(capture).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(capture).toHaveBeenCalledTimes(2);
    p.watch(false);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(capture).toHaveBeenCalledTimes(2);
  });

  it("erro na captura não derruba o timer", async () => {
    const capture = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(payload);
    const send = vi.fn();
    const p = new OverviewPreviews({ capture, send });
    p.watch(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(send).toHaveBeenCalledTimes(1);
    p.stop();
  });

  it("shouldCapture=false não captura nem envia, mas mantém o timer", async () => {
    let ok = false;
    const capture = vi.fn(async () => payload);
    const send = vi.fn();
    const p = new OverviewPreviews({ capture, send, shouldCapture: () => ok });
    p.watch(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(capture).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    ok = true;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(capture).toHaveBeenCalledTimes(1);
    p.stop();
  });

  it("watch(false) com captura em andamento não envia", async () => {
    let resolve!: (v: OverviewPreviewsPayload) => void;
    const capture = vi.fn(() => new Promise<OverviewPreviewsPayload>((r) => { resolve = r; }));
    const send = vi.fn();
    const p = new OverviewPreviews({ capture, send });
    p.watch(true);
    await vi.advanceTimersByTimeAsync(0);
    p.watch(false);
    resolve(payload);
    await vi.advanceTimersByTimeAsync(0);
    expect(send).not.toHaveBeenCalled();
  });
});
