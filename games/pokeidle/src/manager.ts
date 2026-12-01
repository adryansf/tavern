import { msgs, Mutex, TaskGroup, Vault, sleep, tx, type BrowserBridge, type Dict } from "@tavern/core";
import * as config from "./config.ts";
import { ChatHub } from "./chat.ts";
import { PublicFichas } from "./api/pokemon-sheet-api.ts";
import { LadderCache } from "./pvp-ladder.ts";
import { MonthlyCache } from "./pvp-monthly.ts";
import { AccountConnection } from "./connection.ts";
import { MarketService } from "./market-service.ts";
import type { DailyStats, Notifier } from "./notify.ts";
import { SessionStore } from "./session-stats.ts";
import type { Store } from "./store.ts";

const tm = msgs({
  limite: { pt: "limite de {n} contas", en: "limit of {n} accounts", es: "límite de {n} cuentas" },
});
export class LimitReached extends Error {}
export class AccountManager {
  store: Store;
  notifier: Notifier;
  daily: DailyStats;
  browser: BrowserBridge | null;
  _conns = new Map<number, AccountConnection>();
  _tasks = new Map<number, TaskGroup>();
  _renewed = new Map<number,string>();
  _unsubscribeUnlock: (()=>void) | null=null;
  _codes = config.EXTERNAL_LOGIN_CLOSE_CODES;
  _lifecycle = new Mutex();
  market: MarketService;
  chat = new ChatHub();
  pvpLadder = new LadderCache();
  pvpMonthly = new MonthlyCache();
  fichas = new PublicFichas();
  constructor(store: Store, notifier: Notifier, daily: DailyStats, opts: { browser: BrowserBridge | null }) {
    this.store = store;
    this.notifier = notifier;
    this.daily = daily;
    this.browser = opts.browser;
    this.market = new MarketService(this, store, notifier);
  }
  settings(): config.Settings {
    return {
      wsUrl: this.store.getSetting("ws_url") || config.DEFAULT_WS_URL,
      externalLoginCodes: this._codes,
      accounts: [],
    };
  }
  connections() {
    return [...this._conns.values()].sort((a, b) => a.acc.index - b.acc.index);
  }
  get(id: number) {
    return this._conns.get(id) ?? null;
  }
  _onAuthStatus(id: number, status: string, detail: string) {
    this.store.setTokenStatus(id, status, detail);
  }
  _onTokenRenewed(id: number, token: string) {
    const vault=this.store.secrets;
    if(vault instanceof Vault && vault.status()==="locked") {
      // Enquanto o cofre está trancado a sessão segue usando o token em memória.
      this._renewed.set(id,token);
      this._unsubscribeUnlock ??= vault.onChange(status=>{
        if(status!=="unlocked") return;
        try {
          for(const [accountId,value] of this._renewed) this.store.setToken(accountId,value);
        } finally {
          this._renewed.clear(); this._unsubscribeUnlock?.(); this._unsubscribeUnlock=null;
        }
      });
      return;
    }
    this.store.setToken(id, token);
  }
  _onCapture(data: Dict) {
    this.store.addCapture(data);
  }
  _spawn(row: Dict, opts: { startAutomationPaused?: boolean } = {}) {
    if (this._conns.has(row.id)) return;
    // Sem pedido explícito, volta com o último ON/OFF que a pessoa escolheu (conta nova: desligada).
    const startAutomationPaused = opts.startAutomationPaused ?? row.automation_paused !== false;
    const acc = config.buildAccountConfig(row);
    const conn = new AccountConnection(acc, this.settings(), this.notifier, this.daily, {
      browser: this.browser,
      startAutomationPaused,
      startManualPaused: Boolean(row.manual_paused),
      startFarmPaused: Boolean(row.farm_paused),
    });
    conn.onAuthStatus = this._onAuthStatus.bind(this);
    conn.onTokenRenewed = this._onTokenRenewed.bind(this);
    conn.onManualPauseChanged = (id, paused) => this.store.setAccountManualPaused(id, paused);
    conn.onFarmPauseChanged = (id, paused) => this.store.setAccountFarmPaused(id, paused);
    conn.onAutomationPausedChanged = (id, paused) => this.store.setAccountAutomationPaused(id, paused);
    conn.onCapture = this._onCapture.bind(this);
    conn.onChat = this.chat.handleFrame.bind(this.chat);
    conn.onOnline = this.chat.onOnline.bind(this.chat);
    conn.onPvpTable = this.pvpLadder.handleFrame.bind(this.pvpLadder);
    conn.onPvpMonth = this.pvpMonthly.handleFrame.bind(this.pvpMonthly);
    conn.onFicha = this.fichas.handleFrame.bind(this.fichas);
    const group = new TaskGroup();
    this._conns.set(acc.index, conn);
    this._tasks.set(acc.index, group);
    group.spawn("acc" + acc.index, (s) => conn.runForever(s));
  }
  async _stop(id: number) {
    const group = this._tasks.get(id);
    this._tasks.delete(id);
    this._conns.delete(id);
    await group?.cancelAll();
  }
  async startAll() {
    config.setExternalLoginWaitMin(this.store.getSetting("external_login_wait_min"));
    // Instalações antigas guardavam um ID de aparelho por conta: todas passam a usar o mesmo (ver DEVICE_SETTING).
    this.store.applySharedDeviceId();
    let started = 0;
    for (const row of this.store.listAccounts()) {
      if (!row.enabled) continue;
      if (config.MAX_ACCOUNTS && started >= config.MAX_ACCOUNTS) break;
      this._spawn(row);
      started++;
    }
  }
  async run(signal: AbortSignal = new AbortController().signal) {
    const market = new TaskGroup();
    try {
      await this.startAll();
      market.spawn("market", (s) => this.market.run(s));
      while (!signal.aborted) await sleep(3600, signal);
    } finally {
      this._unsubscribeUnlock?.();
      this._unsubscribeUnlock = null;
      market.controller.abort();
      await Promise.all([...this._tasks.keys()].map((id) => this._stop(id)));
      await market.cancelAll();
    }
  }
  add(data: Dict) {
    if (config.MAX_ACCOUNTS && this.store.countAccounts() >= config.MAX_ACCOUNTS)
      throw new LimitReached(tx(tm.limite, { n: config.MAX_ACCOUNTS }));
    const id = this.store.addAccount({ ...data, device_id: this.store.sharedDeviceId(data.device_id) }),
      row = this.store.getAccount(id);
    if (row?.enabled) this._spawn(row);
    return id;
  }
  async update(id: number, changes: Dict, opts: { resetAutomation?: boolean } = {}) {
    if (!this.store.getAccount(id)) return false;
    const resetAuto = Boolean(opts.resetAutomation || "token" in changes);
    if ("token" in changes) this._renewed.delete(id);
    // O ID de aparelho é um só para o app: trocá-lo numa conta troca em todas, e as outras reconectam com ele.
    let others: number[] = [];
    if ("device_id" in changes) {
      const { device_id, ...rest } = changes;
      others = this.store.applySharedDeviceId(String(device_id)).filter((o) => o !== id);
      changes = rest;
    }
    this.store.updateAccount(id, changes);
    for (const o of others) await this.restart(o);
    if (resetAuto) this.store.setAccountAutomationPaused(id, true); // relogin: volta desligada, inclusive na próxima abertura
    return this.restart(id, resetAuto ? { startAutomationPaused: true } : {});
  }
  async restart(id: number, opts: { startAutomationPaused?: boolean } = {}) {
    return this._lifecycle.run(async () => {
      // Sem conexão ativa, _spawn usa o último ON/OFF salvo no banco. A pausa temporária por input na janela do
      // jogo não passa adiante: ela não é salva e não pode virar uma pausa manual permanente na conexão nova.
      const cur = this._conns.get(id);
      const startAutomationPaused =
        opts.startAutomationPaused ?? (cur && cur.automationReason !== "user-input" ? cur.automationPaused : undefined);
      await this._stop(id);
      const row = this.store.getAccount(id);
      if (row?.enabled) this._spawn(row, { startAutomationPaused });
      return !!row;
    });
  }
  async remove(id: number) {
    return this._lifecycle.run(async () => {
      if (!this.store.getAccount(id)) return false;
      this._renewed.delete(id);
      await this._stop(id);
      this.store.deleteAccount(id);
      SessionStore.shared().delete("acc" + id);
      return true;
    });
  }
  async applyGlobalSettings() {
    this.notifier.applyStore(this.store);
    this.daily.setSchedule(
      Number(this.store.getSetting("report_hour") || 0),
      this.store.reportTz(),
    );
    config.setExternalLoginWaitMin(this.store.getSetting("external_login_wait_min"));
    if (this.connections().some((c) => c.settings.wsUrl !== this.settings().wsUrl))
      for (const id of [...this._conns.keys()]) await this.restart(id);
  }
}
