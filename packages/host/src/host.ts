/**
 * Builds the runtime shared by the desktop app (utility process):
 * vault (host-level), hub, game runtime(s) and the combined router.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Hub, HttpError, Router, Vault, createLogger, getLang, isLang, setLang, type BrowserBridge, type GameModule, type GameRuntime, type KeyKeeper } from "@tavern/core";
import { fileVaultStorage } from "./vault-file.ts";

const log = createLogger("host");

export interface HostOptions {
  dataDir: string;
  games: GameModule[];
  browser?: BrowserBridge | null;
  keeper?: KeyKeeper | null;
  appVersion?: string;
}

export interface Host {
  vault: Vault;
  hub: Hub;
  router: Router;
  runtimes: Map<string, GameRuntime>;
  stop(): Promise<void>;
}

export async function createHost(opts: HostOptions): Promise<Host> {
  const vault = new Vault(fileVaultStorage(opts.dataDir), opts.keeper ?? null);
  const hub = new Hub();
  const router = new Router();
  const runtimes = new Map<string, GameRuntime>();

  // Idioma do app (erros, avisos e notificações do núcleo). A interface informa a escolha; fica salvo para valer
  // também nas notificações enviadas com a janela fechada.
  const langFile = join(opts.dataDir, "lang.json");
  try {
    if (existsSync(langFile)) {
      const saved = (JSON.parse(readFileSync(langFile, "utf8")) as { lang?: unknown }).lang;
      if (isLang(saved)) setLang(saved);
    }
  } catch {
    /* arquivo ilegível: fica no padrão */
  }
  router.get("/api/host/lang", () => ({ lang: getLang() }));
  router.put("/api/host/lang", (req) => {
    const lang = (req.body as { lang?: unknown } | null)?.lang;
    if (!isLang(lang)) throw new HttpError(400, "invalid lang");
    setLang(lang);
    try {
      mkdirSync(opts.dataDir, { recursive: true });
      writeFileSync(langFile, JSON.stringify({ lang }));
    } catch (e) {
      log.exception("could not save lang", e);
    }
    return { lang };
  });

  router.get("/api/host/info", () => ({
    version: opts.appVersion ?? "dev",
    games: opts.games.map((g) => ({ id: g.id, name: g.name, site: g.site ?? null })),
    vault: vault.status(),
    browser: Boolean(opts.browser?.available()),
  }));

  for (const game of opts.games) {
    const rt = await game.create({
      dataDir: join(opts.dataDir, game.id),
      vault,
      hub,
      browser: opts.browser ?? null,
      appVersion: opts.appVersion ?? "dev",
    });
    runtimes.set(game.id, rt);
    router.include(rt.router);
    // Router middlewares registered by the game (auth/lock gate) apply to the whole host router.
    for (const mw of rt.router.middlewares) router.use(mw);
  }

  let started = false;
  const startAll = async () => {
    if (started) return;
    started = true;
    for (const [id, rt] of runtimes) {
      try {
        await rt.start();
        log.info(`game ${id} started`);
      } catch (e) {
        log.exception(`game ${id} failed to start`, e);
      }
    }
  };
  vault.onChange((s) => {
    if (s === "unlocked") void startAll();
  });
  if (vault.status() === "locked") await vault.unlockFromKeeper();
  if (vault.status() === "unlocked") await startAll();

  return {
    vault,
    hub,
    router,
    runtimes,
    async stop() {
      for (const rt of runtimes.values()) await rt.stop().catch(() => {});
    },
  };
}
