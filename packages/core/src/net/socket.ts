/**
 * Frame transport abstraction. The game logic only ever sees a `FrameConnection`:
 *  - DirectSocket: the app speaks the game's WebSocket protocol itself.
 *  - Bridge connections (browser mode): frames come from / go to a real game page.
 */
import WebSocket from "ws";

/** Closed with a close frame (websockets.ConnectionClosed). */
export class ConnectionClosedError extends Error {
  code: number | null;
  reason: string;
  constructor(code: number | null, reason = "") {
    super(`connection closed (code ${code ?? "none"})`);
    this.name = "ConnectionClosed";
    this.code = code;
    this.reason = reason;
  }
}

/** HTTP status other than 101 on the upgrade (websockets.InvalidStatus). */
export class InvalidStatusError extends Error {
  status: number;
  constructor(status: number) {
    super(`HTTP ${status} on upgrade`);
    this.name = "InvalidStatus";
    this.status = status;
  }
}

/** What game managers hold to send frames. */
export interface FrameSink {
  send(data: string): Promise<void>;
}

export interface FrameConnection extends FrameSink {
  readonly open: boolean;
  /** Async iterator of raw text frames; ends normally never — throws ConnectionClosedError when closed. */
  messages(): AsyncIterableIterator<string>;
  close(code?: number, reason?: string): Promise<void>;
  /** Transport kind for UI/logs. */
  readonly kind: "direct" | "browser";
}

export interface DirectConnectOptions {
  /** seconds; 0 disables */
  pingInterval?: number;
  /** seconds without pong before closing */
  pingTimeout?: number;
  /** seconds */
  openTimeout?: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/** Queue that turns push events into an async iterator ending with an error. */
export class FrameQueue {
  items: string[] = [];
  waiter: { resolve: (v: IteratorResult<string>) => void; reject: (e: unknown) => void } | null = null;
  error: unknown = null;

  push(s: string): void {
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.resolve({ value: s, done: false });
    } else this.items.push(s);
  }

  fail(e: unknown): void {
    if (this.error) return;
    this.error = e;
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.reject(e);
    }
  }

  iterator(): AsyncIterableIterator<string> {
    const self = this;
    return {
      [Symbol.asyncIterator]() {
        return this;
      },
      next(): Promise<IteratorResult<string>> {
        if (self.items.length) return Promise.resolve({ value: self.items.shift()!, done: false });
        if (self.error) return Promise.reject(self.error);
        return new Promise((resolve, reject) => (self.waiter = { resolve, reject }));
      },
      return(): Promise<IteratorResult<string>> {
        return Promise.resolve({ value: undefined, done: true });
      },
    };
  }
}

export class DirectSocket implements FrameConnection {
  readonly kind = "direct" as const;
  ws: WebSocket;
  queue = new FrameQueue();
  pingTimer: NodeJS.Timeout | null = null;
  lastPong = Date.now();

  constructor(ws: WebSocket, opts: DirectConnectOptions) {
    this.ws = ws;
    ws.on("message", (data, isBinary) => {
      this.queue.push(isBinary ? Buffer.from(data as Buffer).toString("utf8") : data.toString());
    });
    ws.on("pong", () => (this.lastPong = Date.now()));
    ws.on("close", (code, reason) => {
      this.stopPing();
      this.queue.fail(new ConnectionClosedError(code === 1005 ? null : code, reason.toString()));
    });
    ws.on("error", () => {
      /* 'close' always follows */
    });
    const interval = opts.pingInterval ?? 30;
    const timeout = opts.pingTimeout ?? 90;
    if (interval > 0) {
      this.pingTimer = setInterval(() => {
        if (Date.now() - this.lastPong > timeout * 1000) {
          ws.terminate();
          return;
        }
        try {
          ws.ping();
        } catch {
          /* closed */
        }
      }, interval * 1000);
      this.pingTimer.unref?.();
    }
  }

  get open(): boolean {
    return this.ws.readyState === WebSocket.OPEN;
  }

  stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  send(data: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.ws.readyState !== WebSocket.OPEN) return reject(new ConnectionClosedError(null, "not open"));
      this.ws.send(data, (err) => (err ? reject(err) : resolve()));
    });
  }

  messages(): AsyncIterableIterator<string> {
    return this.queue.iterator();
  }

  close(code = 1000, reason = ""): Promise<void> {
    return new Promise((resolve) => {
      if (this.ws.readyState === WebSocket.CLOSED) return resolve();
      this.ws.once("close", () => resolve());
      try {
        this.ws.close(code, reason);
      } catch {
        this.ws.terminate();
      }
      setTimeout(() => {
        this.ws.terminate();
        resolve();
      }, 3000).unref?.();
    });
  }

  /** Open a direct WebSocket. */
  static connect(url: string, opts: DirectConnectOptions = {}): Promise<DirectSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url, {
        handshakeTimeout: (opts.openTimeout ?? 20) * 1000,
        maxPayload: 0, // 'welcome' is a big snapshot: no limit
        perMessageDeflate: true,
        headers: opts.headers,
      });
      let settled = false;
      // O signal costuma viver a vida toda da conta (um por runForever): o listener sai assim que o connect termina,
      // senão cada tentativa de reconexão deixaria um listener (e o WebSocket morto) preso nele.
      const onAbort = () => fail(Object.assign(new Error("aborted"), { name: "AbortError" }));
      const done = () => opts.signal?.removeEventListener("abort", onAbort);
      const fail = (e: unknown) => {
        if (settled) return;
        settled = true;
        done();
        try {
          ws.terminate();
        } catch {
          /* ignore */
        }
        reject(e);
      };
      ws.once("unexpected-response", (_req, res) => fail(new InvalidStatusError(res.statusCode ?? 0)));
      ws.once("error", (e) => fail(e));
      ws.once("close", (code, reason) => fail(new ConnectionClosedError(code, reason.toString())));
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      if (opts.signal?.aborted) onAbort();
      ws.once("open", () => {
        if (settled) return;
        settled = true;
        done();
        ws.removeAllListeners("unexpected-response");
        ws.removeAllListeners("error");
        ws.removeAllListeners("close");
        resolve(new DirectSocket(ws, opts));
      });
    });
  }
}
