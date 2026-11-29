/** Messages exchanged between the Electron main process and the core utility process. */
import type { BrowserSessionOptions, Req } from "@tavern/core";

export type MainToCore =
  | { t: "req"; id: number; req: Partial<Req> & { method: string; path: string } }
  | { t: "port" } // carries a MessagePort for a renderer's streams
  | { t: "rpc.res"; id: number; ok: boolean; value?: unknown; error?: string }
  | { t: "browser.ev"; sid: string; ev: "in" | "out" | "open" | "close" | "input" | "closed"; args: unknown[] }
  | { t: "shutdown" };

export type CoreToMain =
  | { t: "ready"; vault: string }
  | { t: "res"; id: number; status: number; body: unknown; headers: Record<string, string> }
  | { t: "rpc"; id: number; method: string; args: unknown[] };

/** Renderer <-> core over the per-window MessagePort. */
export type PortIn = { t: "sub"; sid: number; topic: string } | { t: "unsub"; sid: number };
export type PortOut = { t: "msg"; sid: number; msg: unknown };

export type BrowserOpenArgs = [sid: string, opts: BrowserSessionOptions];
