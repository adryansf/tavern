/** Small asyncio equivalents: Event, Lock, TaskGroup. */
import { isAbort } from "./time.ts";
import { createLogger } from "./log.ts";

const log = createLogger("tasks");

/** asyncio.Event */
export class AsyncEvent {
  flag = false;
  waiters: Array<() => void> = [];

  set(): void {
    this.flag = true;
    const w = this.waiters;
    this.waiters = [];
    w.forEach((f) => f());
  }

  clear(): void {
    this.flag = false;
  }

  isSet(): boolean {
    return this.flag;
  }

  wait(signal?: AbortSignal): Promise<void> {
    if (this.flag) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const done = () => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      };
      const onAbort = () => {
        this.waiters = this.waiters.filter((f) => f !== done);
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      };
      this.waiters.push(done);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }
}

/** asyncio.Lock */
export class Mutex {
  tail: Promise<void> = Promise.resolve();
  locked = false;

  async run<T>(fn: () => Promise<T> | T): Promise<T> {
    const prev = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((r) => (release = r));
    await prev;
    this.locked = true;
    try {
      return await fn();
    } finally {
      this.locked = false;
      release();
    }
  }
}

export type TaskFn = (signal: AbortSignal) => Promise<unknown>;

/**
 * Group of background tasks sharing one AbortController (replaces asyncio.create_task + cancel()).
 * A task that throws (other than abort) is logged; it never takes down its siblings.
 */
export class TaskGroup {
  controller = new AbortController();
  tasks = new Set<Promise<unknown>>();

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  spawn(name: string, fn: TaskFn): Promise<unknown> {
    const p = fn(this.controller.signal)
      .catch((e) => {
        if (!isAbort(e)) log.error(`task ${name} failed`, e);
      })
      .finally(() => this.tasks.delete(p));
    this.tasks.add(p);
    return p;
  }

  /** Cancel every task and wait for them to settle. */
  async cancelAll(): Promise<void> {
    this.controller.abort();
    await Promise.allSettled([...this.tasks]);
  }
}
