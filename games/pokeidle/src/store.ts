import { Db, now, pyRound, type Dict, type SecretBox } from "@tavern/core";
import { openSync, closeSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { DEFAULT_WS_URL, systemTimeZone } from "./config.ts";

export const DEVICE_ID_RE = /^[a-zA-Z0-9-]{8,64}$/;
/**
 * ID de aparelho do app (`id-dispositivo` do jogo), o mesmo para todas as contas, como num navegador comum. O jogo
 * usa esse ID para contar contas por aparelho (termos, seção 5: até 4); um ID por conta esconderia isso.
 * Fica fora de SETTING_DEFAULTS: não aparece nas configurações expostas pela API.
 */
export const DEVICE_SETTING = "device_id";
export const SECRET_SETTINGS = new Set(["discord_webhook", "telegram_bot_token", DEVICE_SETTING]);
export const SETTING_DEFAULTS: Record<string, string> = {
  ws_url: DEFAULT_WS_URL,
  discord_webhook: "",
  discord_enabled: "1",
  telegram_bot_token: "",
  telegram_chat_id: "",
  telegram_enabled: "1",
  report_hour: "0",
  report_tz: "", // vazio = segue o fuso do sistema (ver reportTz)
  sniper_enabled: "0",
  alert_sell: "1",
  alert_sell_pct: "30",
  alert_sold: "1",
  external_login_wait_min: "5",
};
export const _SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nick TEXT NOT NULL,
    token TEXT NOT NULL,
    device_id TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    manual_paused INTEGER NOT NULL DEFAULT 0,
    farm_paused INTEGER NOT NULL DEFAULT 0,
    automation_paused INTEGER NOT NULL DEFAULT 1,
    opts TEXT NOT NULL DEFAULT '{}',
    token_status TEXT NOT NULL DEFAULT 'unknown',
    token_detail TEXT NOT NULL DEFAULT '',
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS market_favs (
    item_id INTEGER PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS market_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,            -- 'alert' | 'snipe'
    enabled INTEGER NOT NULL DEFAULT 1,
    spec TEXT NOT NULL,            -- JSON: alvo, moeda, preço máximo, filtros, conta, orçamento...
    spent REAL NOT NULL DEFAULT 0, -- gasto no dia (snipe)
    spent_day TEXT NOT NULL DEFAULT '',
    last_fire REAL NOT NULL DEFAULT 0,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS price_history (
    ts INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    min_gold INTEGER, min_orb INTEGER,
    ads INTEGER NOT NULL, units INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_price_item ON price_history(item_id, ts);
CREATE TABLE IF NOT EXISTS market_sales (
    id INTEGER PRIMARY KEY,          -- id da venda no jogo (único e crescente)
    ts INTEGER NOT NULL,             -- ms
    kind TEXT NOT NULL,              -- item | pokemon
    moeda TEXT NOT NULL,             -- gold | orb
    price REAL NOT NULL,             -- valor total da venda
    qty INTEGER NOT NULL,
    name TEXT NOT NULL,
    species INTEGER,
    shiny INTEGER NOT NULL DEFAULT 0,
    iv INTEGER,
    level INTEGER,
    look INTEGER                     -- looktype do Pokémon (sprite)
);
CREATE INDEX IF NOT EXISTS idx_sales_ts ON market_sales(ts);
CREATE INDEX IF NOT EXISTS idx_sales_name ON market_sales(kind, moeda, name, ts);
CREATE TABLE IF NOT EXISTS market_rule_spend (
    rule_id INTEGER NOT NULL,
    account_id INTEGER NOT NULL,
    day TEXT NOT NULL,
    spent REAL NOT NULL DEFAULT 0,   -- gasto do dia desta conta nesta regra (o orçamento vale por conta)
    PRIMARY KEY (rule_id, account_id)
);
CREATE TABLE IF NOT EXISTS market_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    account_id INTEGER,
    rule_id INTEGER,
    status TEXT NOT NULL,
    text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS captures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    account_id INTEGER NOT NULL,
    account_nick TEXT NOT NULL,
    pokemon_name TEXT NOT NULL,
    poke_id INTEGER,
    looktype INTEGER,
    level INTEGER,
    shiny INTEGER NOT NULL DEFAULT 0,
    ball_id INTEGER,
    success INTEGER NOT NULL,
    chance REAL,
    hunt_slug TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_captures_ts ON captures(ts DESC);
CREATE INDEX IF NOT EXISTS idx_captures_acc ON captures(account_id, ts DESC);
CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    level TEXT NOT NULL DEFAULT 'info',
    title TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    fields TEXT NOT NULL DEFAULT '[]',
    read INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_notifications_ts ON notifications(ts DESC);
`;
export function newDeviceId() {
  return randomUUID();
}
export function mask(secret: string, keep = 4) {
  return !secret ? "" : "…" + (secret.length > keep * 2 ? secret.slice(-keep) : "");
}
function parse(value: string, fallback: any) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export class Store {
  _db: Db;
  path: string;
  secrets: SecretBox;
  CAPTURES_MAX = 5000;
  NOTIFICATIONS_MAX = 300;
  SALES_KEEP_DAYS = 60;
  constructor(path: string, secrets: SecretBox) {
    this.path = path;
    this.secrets = secrets;
    if (path !== ":memory:") {
      mkdirSync(dirname(path),{recursive:true});
      // O SQLite herda o modo do arquivo ao criar o WAL e o índice compartilhado.
      closeSync(openSync(path, "a", 0o600));
    }
    this._db = new Db(path);
    this._db.exec(_SCHEMA);
  }
  _open(value: string, aad: string) {
    return this.secrets.open(value, aad);
  }
  _update(table: string, id: number, fields: Dict) {
    if (!Object.keys(fields).length) return;
    const keys = Object.keys(fields);
    if (keys.length)
      this._db.run(`UPDATE ${table} SET ${keys.map((k) => k + "=?").join(", ")} WHERE id=?`, [
        ...Object.values(fields),
        id,
      ]);
  }
  _row(r: Dict): Dict {
    const slot = "account:" + r.id + ":";
    return {
      id: r.id,
      nick: r.nick,
      token: this._open(r.token, slot + "token"),
      device_id: this._open(r.device_id, slot + "device_id"),
      enabled: !!r.enabled,
      manual_paused: !!r.manual_paused,
      farm_paused: !!r.farm_paused,
      automation_paused: !!r.automation_paused,
      options: parse(r.opts, {}),
      token_status: r.token_status,
      token_detail: r.token_detail,
      created_at: r.created_at,
    };
  }
  listAccounts() {
    return this._db.all("SELECT * FROM accounts ORDER BY id").map((r) => this._row(r));
  }
  getAccount(id: number) {
    const r = this._db.get("SELECT * FROM accounts WHERE id=?", [id]);
    return r ? this._row(r) : null;
  }
  countAccounts() {
    return Number(this._db.get("SELECT COUNT(*) AS n FROM accounts")!.n);
  }
  addAccount(d: Dict, accId: number | null = null) {
    return this._db.tx(() => {
      const id = this._db.run(
        "INSERT INTO accounts(id,nick,token,device_id,created_at) VALUES(?,?,'','',?)",
        [accId, d.nick, now()],
      ).lastInsertRowid;
      this.updateAccount(id, { ...d, token: d.token, device_id: d.device_id });
      return id;
    });
  }
  updateAccount(id: number, d: Dict) {
    const fields: Dict = {};
    const slot = "account:" + id + ":";
    if ("nick" in d) fields.nick = d.nick;
    for (const k of ["token", "device_id"]) if (k in d) fields[k] = this.secrets.seal(d[k], slot + k);
    if ("token" in d || "nick" in d) Object.assign(fields, { token_status: "unknown", token_detail: "" });
    if ("enabled" in d && d.enabled !== undefined) fields.enabled = Number(!!d.enabled);
    if ("manual_paused" in d && d.manual_paused !== undefined) fields.manual_paused = Number(!!d.manual_paused);
    if ("farm_paused" in d && d.farm_paused !== undefined) fields.farm_paused = Number(!!d.farm_paused);
    if ("options" in d)
      fields.opts = JSON.stringify({
        ...parse(this._db.get("SELECT opts FROM accounts WHERE id=?", [id])?.opts, {}),
        ...d.options,
      });
    this._update("accounts", id, fields);
  }
  setToken(id: number, token: string) {
    this._update("accounts", id, { token: this.secrets.seal(token, `account:${id}:token`) });
  }
  setAccountManualPaused(id: number, paused: boolean) {
    this._update("accounts", id, { manual_paused: Number(paused) });
  }
  setAccountAutomationPaused(id: number, paused: boolean) {
    this._update("accounts", id, { automation_paused: Number(paused) });
  }
  setAccountFarmPaused(id: number, paused: boolean) {
    this._update("accounts", id, { farm_paused: Number(paused) });
  }
  setTokenStatus(id: number, status: string, detail = "") {
    this._update("accounts", id, { token_status: status, token_detail: detail });
  }
  deleteAccount(id: number) {
    this._db.run("DELETE FROM accounts WHERE id=?", [id]);
  }
  addCapture(d: Dict) {
    return this._db.tx(() => {
      const id = this._db.run(
        "INSERT INTO captures(ts,account_id,account_nick,pokemon_name,poke_id,looktype,level,shiny,ball_id,success,chance,hunt_slug) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        [
          d.ts || Date.now(),
          d.account_id,
          d.account_nick || "",
          d.pokemon_name || "Desconhecido",
          d.poke_id ?? null,
          d.looktype ?? null,
          d.level ?? null,
          Number(!!d.shiny),
          d.ball_id ?? null,
          Number(!!d.success),
          d.chance ?? null,
          d.hunt_slug || "",
        ],
      ).lastInsertRowid;
      this._db.run(
        "DELETE FROM captures WHERE id NOT IN (SELECT id FROM captures ORDER BY id DESC LIMIT ?)",
        [this.CAPTURES_MAX],
      );
      return id;
    });
  }
  listCaptures({
    accountId = null,
    onlyCaught = false,
    onlyShiny = false,
    limit = 200,
  }: { accountId?: number | null; onlyCaught?: boolean; onlyShiny?: boolean; limit?: number } = {}) {
    return this._db
      .all(
        "SELECT * FROM captures WHERE (? IS NULL OR account_id=?) AND success>=? AND shiny>=? ORDER BY id DESC LIMIT ?",
        [accountId, accountId, Number(onlyCaught), Number(onlyShiny), Math.min(1000, Math.max(1, limit))],
      )
      .map((r) => ({
        id: r.id,
        ts: r.ts,
        accountId: r.account_id,
        account: "acc" + r.account_id,
        nick: r.account_nick,
        name: r.pokemon_name,
        pokeId: r.poke_id,
        looktype: r.looktype,
        level: r.level,
        shiny: !!r.shiny,
        ballId: r.ball_id,
        success: !!r.success,
        chance: r.chance,
        huntSlug: r.hunt_slug,
      }));
  }
  captureStats(accountId: number | null = null) {
    const filter = " FROM captures WHERE (? IS NULL OR account_id=?)";
    const { total, caught, shinySeen, shinyCaught } = this._db.get(
      "SELECT count(*) total,total(success) caught,total(shiny) shinySeen,total(shiny*success) shinyCaught" +
        filter,
      [accountId, accountId],
    )!;
    const byBall = this._db.all(
      "SELECT ball_id ballId,count(*) used,sum(success) caught" +
        filter +
        " AND ball_id IS NOT NULL GROUP BY ball_id",
      [accountId, accountId],
    );
    return {
      total,
      caught,
      failed: total - caught,
      rate: total ? pyRound((caught / total) * 100, 1) : 0,
      shinySeen,
      shinyCaught,
      byBall,
    };
  }
  addNotification(
    title: string,
    message = "",
    { level = "info", fields = [] }: { level?: string; fields?: Dict[] | null } = {},
  ) {
    return this._db.tx(() => {
      const id = this._db.run("INSERT INTO notifications(ts,level,title,message,fields) VALUES(?,?,?,?,?)", [
        Date.now(),
        ["info", "ok", "warn", "error"].includes(level) ? level : "info",
        String(title || "").slice(0, 200),
        String(message || "").slice(0, 1000),
        JSON.stringify(fields || []),
      ]).lastInsertRowid;
      this._db.run(
        "DELETE FROM notifications WHERE id NOT IN (SELECT id FROM notifications ORDER BY id DESC LIMIT ?)",
        [this.NOTIFICATIONS_MAX],
      );
      return id;
    });
  }
  listNotifications(limit = 80) {
    return {
      unreadCount: this._db.get("SELECT count(*) n FROM notifications WHERE read=0")!.n,
      items: this._db
        .all("SELECT * FROM notifications ORDER BY id DESC LIMIT ?", [Math.min(300, Math.max(1, limit))])
        .map((r) => ({ ...r, fields: parse(r.fields, []), read: !!r.read })),
    };
  }
  markNotificationsRead(id: number | null = null) {
    this._db.run("UPDATE notifications SET read=1 WHERE read=0 AND (? IS NULL OR id=?)", [id, id]);
  }
  clearNotifications() {
    this._db.run("DELETE FROM notifications");
  }
  getSetting(key: string): string {
    const r = this._db.get("SELECT value FROM settings WHERE key=?", [key]);
    return r
      ? SECRET_SETTINGS.has(key)
        ? this._open(r.value, "setting:" + key)
        : r.value
      : (SETTING_DEFAULTS[key] ?? "");
  }
  /** Fuso do relatório diário e do dia do orçamento das regras: o escolhido, ou o do sistema (setting vazio). */
  reportTz(): string {
    return this.getSetting("report_tz") || systemTimeZone();
  }
  setSetting(key: string, value: string) {
    this._db.run("INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)", [
      key,
      SECRET_SETTINGS.has(key) ? this.secrets.seal(value, "setting:" + key) : value,
    ]);
  }
  allSettings() {
    return Object.fromEntries(Object.keys(SETTING_DEFAULTS).map((k) => [k, this.getSetting(k)]));
  }
  /**
   * ID de aparelho compartilhado (ver DEVICE_SETTING). Na primeira vez, adota o de uma conta já cadastrada, senão o
   * `preferred` (o que o jogo gravou no login), senão um novo.
   */
  sharedDeviceId(preferred = ""): string {
    const saved = this.getSetting(DEVICE_SETTING);
    if (DEVICE_ID_RE.test(saved)) return saved;
    const id =
      (this.listAccounts() as Dict[]).map((r) => String(r.device_id)).find((d) => DEVICE_ID_RE.test(d)) ??
      (DEVICE_ID_RE.test(preferred) ? preferred : newDeviceId());
    this.setSetting(DEVICE_SETTING, id);
    return id;
  }
  /** Grava `id` (ou o atual) como ID compartilhado e o aplica a todas as contas. Devolve os ids das contas alteradas. */
  applySharedDeviceId(id?: string): number[] {
    if (id !== undefined) {
      if (!DEVICE_ID_RE.test(id)) throw new Error("device id inválido");
      this.setSetting(DEVICE_SETTING, id);
    }
    const shared = this.sharedDeviceId();
    const changed: number[] = [];
    for (const r of this.listAccounts() as Dict[]) {
      if (r.device_id === shared) continue;
      this.updateAccount(r.id, { device_id: shared });
      changed.push(r.id);
    }
    return changed;
  }
  marketFavs(): number[] {
    return this._db.all("SELECT item_id FROM market_favs ORDER BY item_id").map((r) => r.item_id);
  }
  setMarketFav(id: number, on: boolean) {
    this._db.run(
      on ? "INSERT OR IGNORE INTO market_favs VALUES(?)" : "DELETE FROM market_favs WHERE item_id=?",
      [id],
    );
  }
  _rule(r: Dict): Dict {
    return { ...r, enabled: !!r.enabled, spec: parse(r.spec, {}) };
  }
  listRules(kind: string | null = null) {
    return this._db
      .all("SELECT * FROM market_rules WHERE (? IS NULL OR kind=?) ORDER BY id", [kind || null, kind])
      .map((r) => this._rule(r));
  }
  getRule(id: number) {
    const r = this._db.get("SELECT * FROM market_rules WHERE id=?", [id]);
    return r ? this._rule(r) : null;
  }
  addRule(kind: string, spec: Dict, enabled = true) {
    return this._db.run("INSERT INTO market_rules(kind,enabled,spec,created_at) VALUES(?,?,?,?)", [
      kind,
      Number(enabled),
      JSON.stringify(spec),
      now(),
    ]).lastInsertRowid;
  }
  updateRule(id: number, { spec, enabled }: { spec?: Dict | null; enabled?: boolean | null }) {
    const fields: Dict = {};
    if (spec != null) fields.spec = JSON.stringify(spec);
    if (enabled != null) fields.enabled = Number(enabled);
    this._update("market_rules", id, fields);
  }
  deleteRule(id: number) {
    this._db.tx(() => {
      this._db.run("DELETE FROM market_rule_spend WHERE rule_id=?", [id]);
      this._db.run("DELETE FROM market_rules WHERE id=?", [id]);
    });
  }
  ruleSpent(id: number, day: string): number {
    return this._db.get("SELECT spent FROM market_rules WHERE id=? AND spent_day=?", [id, day])?.spent || 0;
  }
  accountSpent(id: number, accountId: number, day: string): number {
    return (
      this._db.get("SELECT spent FROM market_rule_spend WHERE rule_id=? AND account_id=? AND day=?", [
        id,
        accountId,
        day,
      ])?.spent || 0
    );
  }
  addRuleSpent(id: number, day: string, amount: number, accountId: number | null = null) {
    this._db.tx(() => {
      if (accountId != null)
        this._db.run(
          "INSERT OR REPLACE INTO market_rule_spend(rule_id,account_id,day,spent) VALUES(?,?,?,?)",
          [id, accountId, day, this.accountSpent(id, accountId, day) + amount],
        );
      this._update("market_rules", id, { spent_day: day, spent: this.ruleSpent(id, day) + amount });
    });
  }
  touchRule(id: number) {
    this._update("market_rules", id, { last_fire: now() });
  }
  addPriceSnapshot(ts: number, rows: any[][]) {
    this._db.tx(() => {
      for (const r of rows) this._db.run("INSERT INTO price_history VALUES(?,?,?,?,?,?)", [ts, ...r]);
      this._db.run("DELETE FROM price_history WHERE ts<?", [ts - 45 * 86400000]);
    });
  }
  priceHistory(id: number, sinceMs: number) {
    return this._db.all(
      "SELECT ts,min_gold minGold,min_orb minOrb,ads,units FROM price_history WHERE item_id=? AND ts>=? ORDER BY ts",
      [id, sinceMs],
    );
  }
  lastPriceSnapshotTs(): number {
    return this._db.get("SELECT max(ts) ts FROM price_history")!.ts || 0;
  }
  lastSaleId(): number {
    return this._db.get("SELECT max(id) id FROM market_sales")!.id || 0;
  }
  addSales(rows: any[][]) {
    if (!rows.length) return 0;
    return this._db.tx(() => {
      let added = 0;
      for (const r of rows)
        added += this._db.run(
          "INSERT OR IGNORE INTO market_sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
          r,
        ).changes;
      this._db.run("DELETE FROM market_sales WHERE ts<?", [Date.now() - this.SALES_KEEP_DAYS * 86400000]);
      return added;
    });
  }
  salesQuery(sql: string, params: Dict) {
    return this._db.all(sql, params);
  }
  addMarketLog(accountId: number | null, ruleId: number | null, status: string, text: string) {
    this._db.tx(() => {
      this._db.run("INSERT INTO market_log(ts,account_id,rule_id,status,text) VALUES(?,?,?,?,?)", [
        now(),
        accountId,
        ruleId,
        status,
        text.slice(0, 500),
      ]);
      this._db.run(
        "DELETE FROM market_log WHERE id NOT IN (SELECT id FROM market_log ORDER BY id DESC LIMIT 300)",
      );
    });
  }
  marketLog(limit = 100) {
    return this._db.all(
      "SELECT id,ts,account_id accountId,rule_id ruleId,status,text FROM market_log ORDER BY id DESC LIMIT ?",
      [limit],
    );
  }
}
