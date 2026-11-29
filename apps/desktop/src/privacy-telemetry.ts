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
const CONSENT_VERSION = 1;
const DAY_MS = 24 * 60 * 60 * 1000;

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

  constructor(userDataDir: string) {
    this.file = join(userDataDir, "privacy-telemetry.json");
    this.preferences = this.read();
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
    if (this.posthog) this.recordAppUse();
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
        beforeSend: (event) => {
          // Only our allow-listed event names and properties should ever reach the service.
          if (event.event !== "tavern_app_opened" && event.event !== "tavern_app_active") return null;
          const properties = event.properties ?? {};
          event.properties = {
            app_version: typeof properties.app_version === "string" ? properties.app_version : app.getVersion(),
            platform: process.platform,
            architecture: process.arch,
            $geoip_disable: true,
          };
          return event;
        },
      });
    }
    await this.posthog.enable().catch(() => undefined);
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
      if (value.configFingerprint !== configFingerprint) return { ...defaults(), installationId: typeof value.installationId === "string" ? value.installationId : null };
      return {
        ...defaults(),
        analytics: value.consentVersion === CONSENT_VERSION && value.analytics === true,
        diagnostics: value.consentVersion === CONSENT_VERSION && value.diagnostics === true,
        consentVersion: CONSENT_VERSION,
        configFingerprint,
        updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : null,
        analyticsGrantedAt: typeof value.analyticsGrantedAt === "string" ? value.analyticsGrantedAt : null,
        analyticsRevokedAt: typeof value.analyticsRevokedAt === "string" ? value.analyticsRevokedAt : null,
        diagnosticsGrantedAt: typeof value.diagnosticsGrantedAt === "string" ? value.diagnosticsGrantedAt : null,
        diagnosticsRevokedAt: typeof value.diagnosticsRevokedAt === "string" ? value.diagnosticsRevokedAt : null,
        installationId: typeof value.installationId === "string" ? value.installationId : null,
        lastActiveAt: typeof value.lastActiveAt === "number" ? value.lastActiveAt : null,
      };
    } catch {
      // On unreadable/corrupt preferences, fail closed: no optional data is sent.
      return defaults();
    }
  }

  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, `${JSON.stringify(this.preferences, null, 2)}\n`, { mode: 0o600 });
  }
}
