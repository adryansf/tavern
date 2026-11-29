/**
 * Runtime do PokéIdle: gerenciador de contas + rotas do painel, tudo no mesmo processo.
 *
 * O host (app desktop) já entrega o cofre (`ctx.vault`, cabeçalho em <dataDir>/vault.json, do host) e o Hub.
 * `createRuntime(ctx)` monta Store(<dataDir>/app.db, cofre como SecretBox), Notifier, DailyStats, AccountManager e
 * o Router; o banco pode ser aberto com o cofre trancado (só os segredos exigem a chave).
 * `start()` é chamado pelo host depois do primeiro desbloqueio: conecta as contas e liga os laços
 * (gerenciador, notificações, relatório diário, telemetria). `stop()` cancela tudo.
 */
import { diskCache } from "./disk-cache.ts";
import { join } from "node:path";
import { createLogger, pyInt, Router, TaskGroup, type GameRuntime, type HostContext } from "@tavern/core";
import { Auth, registerAuthRoutes } from "./auth.ts";
import { AccountManager } from "./manager.ts";
import { DailyStats, Notifier } from "./notify.ts";
import { SessionStore } from "./session-stats.ts";
import { Store } from "./store.ts";
import { registerTelemetryRoutes, TelemetryPublisher } from "./telemetry.ts";
import { registerAdminRoutes } from "./api/admin-api.ts";
import { registerMarketRoutes } from "./api/market-api.ts";
import { registerActionRoutes } from "./api/actions-api.ts";
import { registerFeatureRoutes } from "./api/features-api.ts";
import { registerChatRoutes } from "./api/chat-api.ts";
import { registerPvpRoutes } from "./api/pvp-api.ts";
import { registerPvpTeamRoutes } from "./api/pvp-team-api.ts";
import { registerPokemonSheetRoutes } from "./api/pokemon-sheet-api.ts";
import { registerSpriteRoutes } from "./api/sprite-api.ts";

const log = createLogger("main");

export interface PokeIdleRuntime extends GameRuntime {
  store: Store;
  manager: AccountManager;
  auth: Auth;
  notifier: Notifier;
  daily: DailyStats;
  telemetry: TelemetryPublisher;
  readonly running: boolean;
}

export function createRuntime(ctx: HostContext): PokeIdleRuntime {
  const store = new Store(join(ctx.dataDir, "app.db"), ctx.vault);
  diskCache.setDir(join(ctx.dataDir, "cache")); // sprites e atlas baixados ficam entre uma abertura e outra
  // Estado da sessão (tempo/itens/shinies) na pasta de dados do jogo, nunca ao lado do código.
  SessionStore._shared ??= new SessionStore(join(ctx.dataDir, "session_state.json"));

  const auth = new Auth(store, ctx.vault);

  // Os gateways (webhook/token do Telegram) são segredos: só lidos no start(), com o cofre aberto.
  const notifier = new Notifier("", { store });
  const daily = new DailyStats({
    path: join(ctx.dataDir, "daily_state.json"),
    reportHour: pyInt(store.getSetting("report_hour") || 0, 0),
    tzName: store.reportTz(),
  });
  const manager = new AccountManager(store, notifier, daily, { browser: ctx.browser });
  const telemetry = new TelemetryPublisher(ctx.hub, () => manager.connections(), store, 1);

  const router = new Router();
  router.use(auth.middleware());
  registerAuthRoutes(router, auth);
  registerTelemetryRoutes(router, () => manager.connections(), store);
  registerAdminRoutes(router, manager, store, { browser: ctx.browser });
  registerMarketRoutes(router, manager, store);
  registerActionRoutes(router, manager, store);
  registerFeatureRoutes(router, manager, store);
  registerChatRoutes(router, manager, ctx.hub);
  registerPvpRoutes(router, manager, store);
  registerPvpTeamRoutes(router, manager);
  registerPokemonSheetRoutes(router, manager);
  registerSpriteRoutes(router);


  let tasks: TaskGroup | null = null;

  const runtime: PokeIdleRuntime = {
    router, store, manager, auth, notifier, daily, telemetry,
    get running() {
      return tasks !== null;
    },

    async start() {
      if (tasks) return; // o host pode chamar de novo a cada desbloqueio
      if (!auth.unlocked) throw new Error("vault is locked");
      notifier.applyStore(store);
      daily.setSchedule(pyInt(store.getSetting("report_hour") || 0, 0), store.reportTz());
      log.info(`Notificações: Discord=${notifier.discordActive ? "ligado" : "desligado"} | `
        + `Telegram=${notifier.telegramActive ? "ligado" : "desligado"}`);
      const g = (tasks = new TaskGroup());
      // Falha de uma conta nunca derruba as outras (runForever captura erros).
      g.spawn("notifier", (s) => notifier.run(s));
      g.spawn("daily", (s) => daily.run(notifier, s));
      g.spawn("manager", (s) => manager.run(s));
      telemetry.start();
    },

    async stop() {
      const g = tasks;
      tasks = null;
      await telemetry.stop();
      await g?.cancelAll();
    },
  };
  return runtime;
}
