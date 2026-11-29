/**
 * Contract between the host app (desktop) and a game module.
 * Each supported game ships one `GameModule`; the host mounts its router and streams.
 */
import type { Router } from "./router.ts";
import type { Hub } from "./hub.ts";
import type { Vault } from "./vault/vault.ts";
import type { BrowserBridge } from "./browser.ts";

export interface HostContext {
  /** Directory for this game's persistent data (database, caches). */
  dataDir: string;
  vault: Vault;
  hub: Hub;
  /** Present only in the desktop app: opens game pages in real browser windows. */
  browser: BrowserBridge | null;
  appVersion: string;
}

export interface GameRuntime {
  router: Router;
  /** Starts connections and background loops. Called once the vault is unlocked. */
  start(): Promise<void>;
  stop(): Promise<void>;
}

export interface GameModule {
  id: string;
  name: string;
  /** Endereço oficial do jogo, mostrado no seletor de jogos do app. */
  site?: string;
  create(ctx: HostContext): GameRuntime | Promise<GameRuntime>;
}
