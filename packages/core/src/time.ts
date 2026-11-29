/** Time helpers in SECONDS (wall clock and monotonic). */
import { performance } from "node:perf_hooks";

/** time.time(): wall clock, seconds (float). */
export const now = (): number => Date.now() / 1000;
/**
 * time.monotonic(): seconds (float). Anchored at the process start wall-clock (large
 * monotonic values), so timestamps initialised to 0 are always "long ago" and cooldowns behave the same.
 */
const ORIGIN = performance.timeOrigin;
export const monotonic = (): number => (ORIGIN + performance.now()) / 1000;

export class AbortedError extends Error {
  constructor() {
    super("aborted");
    this.name = "AbortError";
  }
}

export class TimeoutError extends Error {
  constructor(message = "timeout") {
    super(message);
    this.name = "TimeoutError";
  }
}

/** asyncio.sleep(seconds). Rejects with AbortedError if the signal fires. */
export function sleep(seconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new AbortedError());
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, Math.max(0, seconds * 1000));
    const onAbort = () => {
      clearTimeout(t);
      reject(new AbortedError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** asyncio.wait_for(promise, seconds). */
export function withTimeout<T>(p: Promise<T>, seconds: number, message?: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new TimeoutError(message)), seconds * 1000);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export interface Cancellable {
  cancel(): void;
}

/** loop.call_later(seconds, fn). */
export function callLater(seconds: number, fn: () => void): Cancellable {
  const t = setTimeout(fn, seconds * 1000);
  t.unref?.();
  return { cancel: () => clearTimeout(t) };
}

export const isAbort = (e: unknown): boolean =>
  e instanceof AbortedError || (e instanceof Error && e.name === "AbortError");
