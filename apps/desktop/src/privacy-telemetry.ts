import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PostHog } from "posthog-node";
import * as Sentry from "@sentry/electron/main";
import { app } from "electron";

declare const __TAVERN_POSTHOG_KEY__: string;
declare const __TAVERN_POSTHOG_HOST__: string;
declare const __TAVERN_SENTRY_DSN__: string;

export const PRIVACY_CONTROLLER = "Adryan Freitas";
export const PRIVACY_CONTACT = "contato@adryanfreitas.dev";
/**
 * Versão do que as estatísticas coletam. Sobe quando o aviso (docs/PRIVACY.md) amplia a coleta: quem tinha permitido
 * as estatísticas volta a ser perguntado (a permissão antiga não vale para a coleta nova). A recusa antiga continua
 * valendo, e a escolha sobre os relatórios de erros (que não mudou) é mantida.
 * v2: seções abertas, fim do guia inicial, resumo diário em faixas, atualização instalada e duração da sessão.
 */
const CONSENT_VERSION = 2;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** Telas da interface que podem ser informadas em `tavern_section_viewed` (as abas de apps/ui/src/App.tsx). */
export const USAGE_SECTIONS = [
  "dashboard",
  "navegador",
  "inventario",
  "colecao",
  "capturas",
  "mapa",
  "mercado",
  "passe",
  "pvp",
  "ajustes",
  "config",
  "chat",
  "jogo_navegador",
] as const;
export type UsageSection = (typeof USAGE_SECTIONS)[number];

/** O que a interface pode pedir para registrar. Tudo o mais é descartado pelo processo principal. */
export type UsageEvent =
  | { event: "tavern_section_viewed"; section: UsageSection }
  | { event: "tavern_onboarding_closed"; step: number }
  | { event: "tavern_usage_summary"; accounts: number; browserGames: number };

/** Propriedades permitidas em cada evento, além de versão, plataforma e arquitetura. */
const EVENT_PROPS: Record<string, readonly string[]> = {
  tavern_app_opened: [],
  tavern_app_active: [],
  tavern_section_viewed: ["section"],
  tavern_onboarding_closed: ["step"],
  tavern_usage_summary: ["accounts", "browser_games"],
  tavern_app_updated: ["previous_version"],
  tavern_session_ended: ["duration"],
};

const COUNT_BUCKETS = ["0", "1", "2-5", "6-10", "11+"] as const;
const DURATION_BUCKETS = ["<5m", "5-30m", "30m-2h", "2-8h", "8h+"] as const;
const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[0-9A-Za-z.]{1,32})?$/;

/** Quantidade em faixas: o número exato de contas não sai do computador. */
export function countBucket(n: unknown): (typeof COUNT_BUCKETS)[number] | null {
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0) return null;
  if (n === 0) return "0";
  if (n === 1) return "1";
  if (n <= 5) return "2-5";
  if (n <= 10) return "6-10";
  return "11+";
}

/** Duração em faixas largas: não dá para reconstruir horários de uso a partir dela. */
export function durationBucket(ms: unknown): (typeof DURATION_BUCKETS)[number] | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return null;
  const min = ms / MINUTE_MS;
  if (min < 5) return "<5m";
  if (min < 30) return "5-30m";
  if (min < 120) return "30m-2h";
  if (min < 480) return "2-8h";
  return "8h+";
}

/** Valida um pedido da interface e devolve só nome e propriedades permitidos (ou null). */
export function sanitizeUsageEvent(raw: unknown): { event: string; properties: Record<string, string | number> } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  switch (r.event) {
    case "tavern_section_viewed":
      return typeof r.section === "string" && (USAGE_SECTIONS as readonly string[]).includes(r.section)
        ? { event: r.event, properties: { section: r.section } }
        : null;
    case "tavern_onboarding_closed":
      return typeof r.step === "number" && Number.isInteger(r.step) && r.step >= 0 && r.step <= 3
        ? { event: r.event, properties: { step: r.step } }
        : null;
    case "tavern_usage_summary": {
      const accounts = countBucket(r.accounts);
      const browserGames = countBucket(r.browserGames);
      return accounts && browserGames ? { event: r.event, properties: { accounts, browser_games: browserGames } } : null;
    }
    default:
      return null;
  }
}

/** Filtro final antes do envio: nome na lista e só as propriedades daquele evento. */
export function allowListedEvent<E extends { event: string; properties?: Record<string, unknown> }>(event: E, appVersion: string): E | null {
  const allowed = EVENT_PROPS[event.event];
  if (!allowed) return null;
  const properties = event.properties ?? {};
  const kept: Record<string, unknown> = {
    app_version: typeof properties.app_version === "string" ? properties.app_version : appVersion,
    platform: process.platform,
    architecture: process.arch,
    $geoip_disable: true,
  };
  for (const key of allowed) {
    const value = properties[key];
    if (typeof value === "string" || typeof value === "number") kept[key] = value;
  }
  event.properties = kept;
  return event;
}

export interface TelemetryChoices {
  analytics: boolean;
  diagnostics: boolean;
}

interface SavedPreferences extends TelemetryChoices {
  consentVersion: number;
  configFingerprint: string;
  updatedAt: string | null;
  analyticsGrantedAt: string | null;
  analyticsRevokedAt: string | null;
  diagnosticsGrantedAt: string | null;
  diagnosticsRevokedAt: string | null;
  installationId: string | null;
  lastActiveAt: number | null;
  /** Última versão aberta neste computador, para registrar `tavern_app_updated`. */
  lastVersion: string | null;
  lastSummaryAt: number | null;
  /** Duração da última sessão com estatísticas ligadas, enviada na abertura seguinte (sair do app não espera rede). */
  pendingSessionMs: number | null;
}

export interface PrivacyTelemetryState {
  analyticsAvailable: boolean;
  diagnosticsAvailable: boolean;
  analyticsHost: string;
  diagnosticsHost: string;
  choices: TelemetryChoices;
  consentUpdatedAt: string | null;
  referenceId: string | null;
  controller: string;
  contact: string;
}

const defaults = (): SavedPreferences => ({
  analytics: false,
  diagnostics: false,
  consentVersion: CONSENT_VERSION,
  configFingerprint: "",
  updatedAt: null,
  analyticsGrantedAt: null,
  analyticsRevokedAt: null,
  diagnosticsGrantedAt: null,
  diagnosticsRevokedAt: null,
  installationId: null,
  lastActiveAt: null,
  lastVersion: null,
  lastSummaryAt: null,
  pendingSessionMs: null,
});

function configuredString(value: unknown): string {
  return typeof value === "string" && value.trim() && !value.includes("__TAVERN_") ? value.trim() : "";
}

// Injetadas pelo build (build.mjs). Fora dele (testes, modo sem build) não existem: a coleta fica desligada.
const posthogKey = configuredString(typeof __TAVERN_POSTHOG_KEY__ !== "undefined" ? __TAVERN_POSTHOG_KEY__ : "");
const posthogHost = configuredString(typeof __TAVERN_POSTHOG_HOST__ !== "undefined" ? __TAVERN_POSTHOG_HOST__ : "") || "https://us.i.posthog.com";
const sentryDsn = configuredString(typeof __TAVERN_SENTRY_DSN__ !== "undefined" ? __TAVERN_SENTRY_DSN__ : "");
const configFingerprint = createHash("sha256").update(`${posthogKey}\n${posthogHost}\n${sentryDsn}`).digest("hex");

function originOf(value: string): string {
  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
}

/** Só o nome do arquivo e a pasta dele: caminhos completos revelam o nome do usuário do sistema. */
const shortPath = (p: unknown) =>
  (typeof p === "string" ? p : "").split(/[\\/]/).filter(Boolean).slice(-2).join("/") || "app";

export function scrubSentryEvent(event: unknown): unknown {
  const clean = structuredClone(event) as Record<string, any>;
  delete clean.request;
  delete clean.extra;
  delete clean.logentry;
  delete clean.message;
  delete clean.transaction;
  delete clean.server_name; // o SDK do Node põe o nome do computador (os.hostname()), que costuma ter o nome da pessoa
  delete clean.modules;
  delete clean.threads;
  clean.breadcrumbs = [];
  clean.tags = { app: "Tavern", app_version: app.getVersion(), platform: process.platform };
  clean.contexts = {
    app: { app_name: "Tavern", app_version: app.getVersion() },
    os: { name: process.platform },
  };
  clean.user = clean.user?.id ? { id: clean.user.id } : undefined;

  for (const value of clean.exception?.values ?? []) {
    const type = typeof value.type === "string" && /^[A-Za-z0-9_$.-]{1,80}$/.test(value.type) ? value.type : "Error";
    value.type = type;
    value.value = type;
    if (value.mechanism) value.mechanism = { type: value.mechanism.type, handled: value.mechanism.handled };
    for (const frame of value.stacktrace?.frames ?? []) {
      frame.filename = shortPath(frame.filename);
      delete frame.abs_path;
      delete frame.module;
      delete frame.vars;
      delete frame.pre_context;
      delete frame.post_context;
      delete frame.context_line;
    }
  }
  for (const image of clean.debug_meta?.images ?? []) {
    if (image && typeof image === "object" && "code_file" in image) image.code_file = shortPath(image.code_file);
  }
  return clean;
}

/** Optional, explicit-consent product analytics and crash reporting for the desktop app. */
export class PrivacyTelemetry {
  private file: string;
  private preferences: SavedPreferences;
  private posthog: PostHog | null = null;
  private sentryStarted = false;
  private activeTimer: NodeJS.Timeout | null = null;
  /** Desde quando as estatísticas estão ligadas nesta sessão (null = desligadas). */
  private sessionStartedAt: number | null = null;
  private sectionsSent = new Set<string>();
  private onboardingSent = false;
  /** Versão anterior, se o app foi atualizado desde a última abertura (lida antes de gravar a atual). */
  private updatedFrom: string | null = null;

  constructor(userDataDir: string) {
    this.file = join(userDataDir, "privacy-telemetry.json");
    this.preferences = this.read();
    const current = app.getVersion();
    const previous = this.preferences.lastVersion;
    if (previous !== current) {
      if (previous && VERSION_RE.test(previous)) this.updatedFrom = previous;
      this.preferences.lastVersion = current;
      this.trySave();
    }
  }

  state(): PrivacyTelemetryState {
    return {
      analyticsAvailable: Boolean(posthogKey),
      diagnosticsAvailable: Boolean(sentryDsn),
      analyticsHost: posthogKey ? originOf(posthogHost) : "",
      diagnosticsHost: originOf(sentryDsn),
      choices: { analytics: this.preferences.analytics, diagnostics: this.preferences.diagnostics },
      consentUpdatedAt: this.preferences.updatedAt,
      referenceId: this.preferences.installationId,
      controller: PRIVACY_CONTROLLER,
      contact: PRIVACY_CONTACT,
    };
  }

  async start(): Promise<void> {
    if (this.preferences.analytics && posthogKey) await this.startAnalytics();
    if (this.preferences.diagnostics && sentryDsn) this.startDiagnostics();
    if (this.posthog) {
      this.recordAppUse();
      this.recordPreviousSession();
      if (this.updatedFrom) this.capture("tavern_app_updated", { previous_version: this.updatedFrom });
    } else if (this.preferences.pendingSessionMs !== null) {
      // Sem permissão agora: a duração guardada não é enviada.
      this.preferences.pendingSessionMs = null;
      this.trySave();
    }
    this.updatedFrom = null;
  }

  /** Pedido da interface (seção aberta, guia inicial, resumo diário). Só eventos da lista e com permissão. */
  track(raw: unknown): void {
    if (!this.posthog || !this.preferences.installationId) return;
    const clean = sanitizeUsageEvent(raw);
    if (!clean) return;
    if (clean.event === "tavern_section_viewed") {
      // Uma vez por seção por sessão: mostra o que é usado, não a sequência de cliques.
      const section = String(clean.properties.section);
      if (this.sectionsSent.has(section)) return;
      this.sectionsSent.add(section);
    } else if (clean.event === "tavern_onboarding_closed") {
      if (this.onboardingSent) return;
      this.onboardingSent = true;
    } else if (clean.event === "tavern_usage_summary") {
      const now = Date.now();
      if (this.preferences.lastSummaryAt !== null && now - this.preferences.lastSummaryAt < DAY_MS) return;
      this.preferences.lastSummaryAt = now;
      this.trySave();
    }
    this.capture(clean.event, clean.properties);
  }

  /** Ao sair: guarda a duração da sessão (em faixas, enviada na próxima abertura, se a permissão continuar). */
  recordQuit(): void {
    if (!this.posthog || this.sessionStartedAt === null) return;
    this.preferences.pendingSessionMs = Date.now() - this.sessionStartedAt;
    this.sessionStartedAt = null;
    this.trySave();
  }

  async updateChoices(raw: unknown): Promise<PrivacyTelemetryState> {
    if (!raw || typeof raw !== "object") return this.state();
    const requested = raw as Partial<TelemetryChoices>;
    const analytics = requested.analytics === true && Boolean(posthogKey);
    const diagnostics = requested.diagnostics === true && Boolean(sentryDsn);
    const changedAnalytics = analytics !== this.preferences.analytics;
    const changedDiagnostics = diagnostics !== this.preferences.diagnostics;

    if (analytics || diagnostics) this.preferences.installationId ??= randomUUID();
    const changedAt = new Date().toISOString();
    if (changedAnalytics) {
      if (analytics) this.preferences.analyticsGrantedAt = changedAt;
      else this.preferences.analyticsRevokedAt = changedAt;
    }
    if (changedDiagnostics) {
      if (diagnostics) this.preferences.diagnosticsGrantedAt = changedAt;
      else this.preferences.diagnosticsRevokedAt = changedAt;
    }
    this.preferences.analytics = analytics;
    this.preferences.diagnostics = diagnostics;
    this.preferences.consentVersion = CONSENT_VERSION;
    this.preferences.configFingerprint = configFingerprint;
    this.preferences.updatedAt = changedAt;
    this.save();

    if (changedAnalytics) {
      if (analytics) {
        await this.startAnalytics();
        this.recordAppUse();
      } else {
        const client = this.posthog;
        this.posthog = null;
        this.sessionStartedAt = null;
        this.preferences.pendingSessionMs = null;
        this.save();
        if (this.activeTimer) clearInterval(this.activeTimer);
        this.activeTimer = null;
        if (client) await client.disable().catch(() => undefined);
      }
    }

    if (changedDiagnostics) {
      if (diagnostics) this.startDiagnostics();
      else if (this.sentryStarted) {
        const client = Sentry.getClient();
        if (client) client.getOptions().enabled = false;
        Sentry.getCurrentScope().setUser(null);
      }
    }

    return this.state();
  }

  reportCoreFailure(): void {
    if (this.preferences.diagnostics && this.sentryStarted) {
      Sentry.captureException(new Error("Tavern core process exited unexpectedly"));
    }
  }

  private async startAnalytics(): Promise<void> {
    if (!posthogKey) return;
    if (!this.posthog) {
      this.posthog = new PostHog(posthogKey, {
        host: posthogHost,
        persistence: "memory",
        defaultOptIn: false,
        disableGeoip: true,
        flushAt: 1,
        flushInterval: 0,
        enableExceptionAutocapture: false,
        // Only our allow-listed event names and properties should ever reach the service.
        beforeSend: (event) => (event ? allowListedEvent(event, app.getVersion()) : null),
      });
    }
    await this.posthog.enable().catch(() => undefined);
    this.sessionStartedAt ??= Date.now();
    if (!this.activeTimer) this.activeTimer = setInterval(() => this.recordDailyActive(), 60 * 60 * 1000);
  }

  private startDiagnostics(): void {
    if (!sentryDsn) return;
    if (this.sentryStarted) {
      const client = Sentry.getClient();
      if (client) client.getOptions().enabled = true;
      if (this.preferences.installationId) Sentry.setUser({ id: this.preferences.installationId });
      return;
    }
    try {
      Sentry.init({
        dsn: sentryDsn,
        ipcMode: Sentry.IPCMode.Classic,
        ipcNamespace: "tavern-sentry",
        release: `tavern@${app.getVersion()}`,
        includeServerName: false, // sem o nome do computador (os.hostname()) nos eventos
        environment: app.isPackaged ? "production" : "development",
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
          stackFrameVariables: false,
          frameContextLines: 0,
        },
        tracesSampleRate: 0,
        maxBreadcrumbs: 0,
        attachScreenshot: false,
        integrations: (integrations) => integrations.filter((i) => !/session|minidump/i.test(i.name)),
        beforeSend: (event) => scrubSentryEvent(event) as typeof event,
      });
      if (this.preferences.installationId) Sentry.setUser({ id: this.preferences.installationId });
      this.sentryStarted = true;
    } catch {
      this.sentryStarted = false;
    }
  }

  private capture(event: string, properties: Record<string, string | number>): void {
    if (!this.posthog || !this.preferences.installationId) return;
    this.posthog.capture({
      distinctId: this.preferences.installationId,
      event,
      properties: { app_version: app.getVersion(), platform: process.platform, architecture: process.arch, ...properties },
      options: { process_person_profile: false },
    });
  }

  private recordPreviousSession(): void {
    const bucket = durationBucket(this.preferences.pendingSessionMs);
    this.preferences.pendingSessionMs = null;
    this.trySave();
    if (bucket) this.capture("tavern_session_ended", { duration: bucket });
  }

  private recordAppUse(): void {
    if (!this.posthog || !this.preferences.installationId) return;
    const properties = {
      app_version: app.getVersion(),
      platform: process.platform,
      architecture: process.arch,
    };
    const base = {
      distinctId: this.preferences.installationId,
      properties,
      options: { process_person_profile: false },
    };
    this.posthog.capture({ ...base, event: "tavern_app_opened" });
    this.recordDailyActive();
  }

  private recordDailyActive(): void {
    if (!this.posthog || !this.preferences.installationId) return;
    const now = Date.now();
    if (this.preferences.lastActiveAt === null || now - this.preferences.lastActiveAt >= DAY_MS) {
      this.posthog.capture({
        distinctId: this.preferences.installationId,
        event: "tavern_app_active",
        properties: { app_version: app.getVersion(), platform: process.platform, architecture: process.arch },
        options: { process_person_profile: false },
      });
      this.preferences.lastActiveAt = now;
      this.save();
    }
  }

  private read(): SavedPreferences {
    try {
      if (!existsSync(this.file)) return defaults();
      const value = JSON.parse(readFileSync(this.file, "utf8")) as Partial<SavedPreferences>;
      const kept = {
        installationId: typeof value.installationId === "string" ? value.installationId : null,
        lastVersion: typeof value.lastVersion === "string" ? value.lastVersion : null,
      };
      if (value.configFingerprint !== configFingerprint) return { ...defaults(), ...kept };
      const sameVersion = value.consentVersion === CONSENT_VERSION;
      // Coleta ampliada: a permissão antiga às estatísticas não vale mais. Quem tinha permitido é perguntado de novo
      // (updatedAt = null); a recusa antiga e a escolha sobre os relatórios de erros continuam valendo.
      const reask = !sameVersion && value.analytics === true;
      return {
        ...defaults(),
        ...kept,
        analytics: sameVersion && value.analytics === true,
        diagnostics: (sameVersion || value.consentVersion === 1) && value.diagnostics === true,
        consentVersion: CONSENT_VERSION,
        configFingerprint,
        updatedAt: !reask && typeof value.updatedAt === "string" ? value.updatedAt : null,
        analyticsGrantedAt: typeof value.analyticsGrantedAt === "string" ? value.analyticsGrantedAt : null,
        analyticsRevokedAt: typeof value.analyticsRevokedAt === "string" ? value.analyticsRevokedAt : null,
        diagnosticsGrantedAt: typeof value.diagnosticsGrantedAt === "string" ? value.diagnosticsGrantedAt : null,
        diagnosticsRevokedAt: typeof value.diagnosticsRevokedAt === "string" ? value.diagnosticsRevokedAt : null,
        lastActiveAt: typeof value.lastActiveAt === "number" ? value.lastActiveAt : null,
        lastSummaryAt: sameVersion && typeof value.lastSummaryAt === "number" ? value.lastSummaryAt : null,
        pendingSessionMs: sameVersion && typeof value.pendingSessionMs === "number" ? value.pendingSessionMs : null,
      };
    } catch {
      // On unreadable/corrupt preferences, fail closed: no optional data is sent.
      return defaults();
    }
  }

  private trySave(): void {
    try {
      this.save();
    } catch {
      // Sem gravar, o pior caso é repetir um evento diário; nunca quebra o app.
    }
  }

  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, `${JSON.stringify(this.preferences, null, 2)}\n`, { mode: 0o600 });
  }
}
