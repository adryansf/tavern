/**
 * Browser mode contract. The desktop main process implements `BrowserBridge`: it opens the real game
 * page in an isolated Chromium session (own cookies/storage) and relays the page's
 * WebSocket frames. The core sees the result as a normal `FrameConnection` (kind "browser").
 */
import { ConnectionClosedError, FrameQueue, type FrameConnection } from "./net/socket.ts";

export interface BrowserSessionOptions {
  /** Stable id: one isolated browser profile per account (e.g. "pokeidle:acc1"). */
  profileId: string;
  url: string;
  title?: string;
  /** localStorage entries injected before the page scripts run (session handoff, no login needed). */
  localStorage?: Record<string, string>;
  /** Substring that identifies the game WebSocket URL among the page's sockets. */
  wsMatch: string;
  show?: boolean;
}

export interface BrowserSessionEvents {
  /** Raw text frame received by the page from the game server. */
  onFrameIn(data: string): void;
  /** Frame sent by the page itself (user playing). */
  onFrameOut(data: string): void;
  /** Game socket opened inside the page. */
  onSocketOpen(): void;
  /** Game socket closed inside the page. */
  onSocketClose(code: number | null, reason: string): void;
  /** User touched the window (mouse/keyboard) — used for auto-pause. */
  onUserInput(): void;
  /** Window was closed by the user. */
  onWindowClosed(): void;
}

export interface BrowserSession {
  /** Sends a frame through the page's own game socket. */
  send(data: string): Promise<void>;
  /** Reads a localStorage key of the page (used to capture the session on login). */
  readLocalStorage(key: string): Promise<string | null>;
  show(): void;
  hide(): void;
  close(): Promise<void>;
  /** Shows the automation banner inside the page. */
  setBanner(text: string, tone: "active" | "paused"): void;
}

export interface BrowserBridge {
  available(): boolean;
  open(opts: BrowserSessionOptions, events: BrowserSessionEvents): Promise<BrowserSession>;
}

/**
 * Adapts a BrowserSession into a FrameConnection, so the account runtime is identical in both modes.
 * Frames the user sends by playing are exposed through `onUserFrame` (the runtime can track them).
 */
export class BrowserFrameConnection implements FrameConnection {
  readonly kind = "browser" as const;
  queue = new FrameQueue();
  session: BrowserSession | null = null;
  isOpen = false;
  onUserFrame: ((data: string) => void) | null = null;
  onUserInput: (() => void) | null = null;
  onWindowClosed: (() => void) | null = null;

  get open(): boolean {
    return this.isOpen && this.session !== null;
  }

  events(): BrowserSessionEvents {
    return {
      onFrameIn: (d) => this.queue.push(d),
      onFrameOut: (d) => this.onUserFrame?.(d),
      onSocketOpen: () => (this.isOpen = true),
      onSocketClose: (code, reason) => {
        this.isOpen = false;
        this.queue.fail(new ConnectionClosedError(code, reason));
      },
      onUserInput: () => this.onUserInput?.(),
      onWindowClosed: () => {
        this.isOpen = false;
        this.queue.fail(new ConnectionClosedError(4999, "browser window closed"));
        this.onWindowClosed?.();
      },
    };
  }

  attach(session: BrowserSession): void {
    this.session = session;
  }

  async send(data: string): Promise<void> {
    if (!this.session || !this.isOpen) throw new ConnectionClosedError(null, "browser socket not open");
    await this.session.send(data);
  }

  messages(): AsyncIterableIterator<string> {
    return this.queue.iterator();
  }

  async close(_code = 1000, _reason = ""): Promise<void> {
    this.isOpen = false;
    const s = this.session;
    this.session = null;
    this.queue.fail(new ConnectionClosedError(_code, _reason));
    await s?.close();
  }
}
