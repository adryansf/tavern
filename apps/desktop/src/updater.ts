/**
 * Atualização automática do app (electron-updater + GitHub Releases de adryansf/tavern).
 *
 * - Só funciona no app empacotado: em desenvolvimento (`app.isPackaged` falso) fica desligada e nada sai pela rede.
 * - O endereço vem do `app-update.yml` que o electron-builder grava dentro do pacote (repositório público, sem token).
 * - Procura uma versão nova pouco depois de abrir e depois a cada 6 horas (a pessoa pode desligar). Baixa em segundo
 *   plano; quando termina, a interface oferece "Reiniciar e atualizar". Se a pessoa não reiniciar, instala ao sair.
 * - Versões beta (pré-lançamentos) só entram se a versão atual já é beta ou se a pessoa pediu ("receber versões beta").
 * - Instalações que não se atualizam sozinhas (Linux .deb/.tar.gz, macOS sem assinatura) só avisam: "Nova versão X
 *   disponível — baixar", que abre a página da versão no GitHub, no navegador do sistema. No macOS isso é decidido
 *   antes de baixar qualquer coisa: o build diz se o app foi assinado (o Squirrel.Mac só recusa a assinatura depois
 *   do download inteiro). Se mesmo assim o Squirrel recusar, a recusa fica salva para esta versão do app.
 * - Falhas ficam no log e no estado mostrado na interface, nunca derrubam o app; as novas tentativas automáticas
 *   esperam cada vez mais (15 min, 30 min, 1 h... até 6 h).
 *
 * O que sai pela rede: pedidos ao github.com (e ao servidor de arquivos dele) com o user agent do Electron, que tem a
 * versão do app e do sistema. Nenhum identificador, conta ou dado do jogo. Veja docs/PRIVACY.md.
 *
 * O módulo não importa o electron-updater: quem cria o atualizador é `createUpdater`, injetado (testes usam um falso).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const RELEASES_URL = "https://github.com/adryansf/tavern/releases";
/** Primeira procura depois de abrir o app (deixa a abertura terminar antes de usar a rede). */
export const STARTUP_DELAY_MS = 20_000;
/** Intervalo entre procuras automáticas. */
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Espera depois da primeira falha; dobra a cada falha seguida, até CHECK_INTERVAL_MS. */
export const RETRY_BASE_MS = 15 * 60 * 1000;

export interface UpdatePrefs {
  /** Procurar atualizações sozinho (padrão: sim). */
  autoCheck: boolean;
  /** Receber versões beta (padrão: não). */
  beta: boolean;
}

export const DEFAULT_PREFS: UpdatePrefs = { autoCheck: true, beta: false };

export type UpdateStatus =
  | "disabled" // app não empacotado (desenvolvimento)
  | "idle" // ainda não procurou
  | "checking"
  | "up-to-date"
  | "downloading"
  | "downloaded" // pronto para instalar
  | "manual" // versão nova, mas esta instalação não se atualiza sozinha: baixar pelo site
  | "error";

/** Por que esta instalação não se atualiza sozinha. */
export type ManualReason = "linux-package" | "mac-unsigned";

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  /** Versão nova encontrada (baixando, pronta ou para baixar manualmente). */
  version: string | null;
  /** Progresso do download, 0–100. */
  percent: number | null;
  /** Página da versão no GitHub (só quando é para baixar manualmente). */
  releaseUrl: string | null;
  /** null = atualiza sozinho. */
  manualReason: ManualReason | null;
  error: string | null;
  lastCheckedAt: number | null;
  prefs: UpdatePrefs;
}

/** O pedaço do `AppUpdater` do electron-updater que este módulo usa. */
export interface UpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowPrerelease: boolean;
  allowDowngrade: boolean;
  logger: unknown;
  on(event: string, listener: (...args: any[]) => void): unknown;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
}

export interface UpdaterLog {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

/** Emissor do `autoUpdater` nativo do Electron (só o evento "before-quit-for-update" interessa aqui). */
export interface QuitSignal {
  on(event: "before-quit-for-update", listener: () => void): unknown;
}

export interface UpdaterDeps {
  isPackaged: boolean;
  /** O build do macOS foi assinado (definido no build.mjs). Sem assinatura o Squirrel.Mac não instala nada. */
  macSigned: boolean;
  currentVersion: string;
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  /** Arquivo JSON das preferências (na pasta de dados do app, como as outras preferências do desktop). */
  prefsFile: string;
  /** Cria o atualizador. "manual" = só procura (sem baixar), para instalações que não se atualizam sozinhas. */
  createUpdater(mode: "auto" | "manual"): UpdaterLike;
  /** Abre um endereço no navegador do sistema (só recebe páginas de versão do GitHub do Tavern). */
  openExternal(url: string): void;
  /**
   * `autoUpdater` nativo do Electron. Ele emite "before-quit-for-update" quando a instalação de fato vai fechar o app
   * (no macOS pelo Squirrel, antes de fechar as janelas; no Windows/Linux o electron-updater emite o mesmo evento).
   */
  quitSignal?: QuitSignal;
  /**
   * Chamado só quando o app vai mesmo fechar para instalar (o app normalmente só se esconde na bandeja ao fechar a
   * janela). Não é chamado se `quitAndInstall` não fizer nada (instalador ausente, assinatura recusada...).
   */
  onQuitForUpdate?(): void;
  onState?(state: UpdateState): void;
  log?: UpdaterLog;
}

const consoleLog: UpdaterLog = {
  info: (m) => console.info(`[updater] ${m}`),
  warn: (m) => console.warn(`[updater] ${m}`),
  error: (m) => console.error(`[updater] ${m}`),
};

/** "1.2.0-beta.1" é pré-lançamento; "1.2.0" e "1.2.0+build" não. */
export function isPrerelease(version: string): boolean {
  return version.split("+")[0]!.includes("-");
}

/**
 * Linux só se atualiza sozinho rodando como AppImage (o AppImage define a variável APPIMAGE). Pacotes .deb pedem
 * senha de administrador para instalar e o .tar.gz não tem instalador: os dois só recebem o aviso com o link.
 */
export function detectManualReason(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
  macSigned = true,
): ManualReason | null {
  if (platform === "linux" && !env.APPIMAGE) return "linux-package";
  // macOS sem assinatura: o Squirrel.Mac só recusa depois de baixar o .zip inteiro. Melhor nem baixar.
  if (platform === "darwin" && !macSigned) return "mac-unsigned";
  return null;
}

/**
 * Erros do Squirrel.Mac que significam "este app não pode se substituir": sem assinatura de código (ou assinatura que
 * não confere) e app aberto direto do .dmg (volume só de leitura). Nesses casos o app passa a só avisar com o link.
 */
export function isUnsupportedMacError(platform: NodeJS.Platform, err: unknown): boolean {
  if (platform !== "darwin") return false;
  const text = err instanceof Error ? `${err.message} ${(err as { code?: unknown }).code ?? ""}` : String(err);
  return /code ?sign|signature|not signed|SQRLCodeSignature|read-only volume|translocat/i.test(text);
}

const VERSION_RE = /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** Página da versão no GitHub. Versão com formato estranho cai na página da última versão. */
export function releaseUrlFor(version: string | null): string {
  if (!version || version.length > 64 || !VERSION_RE.test(version)) return `${RELEASES_URL}/latest`;
  return `${RELEASES_URL}/tag/${version.startsWith("v") ? version : `v${version}`}`;
}

/** Só abre páginas https do repositório do Tavern no GitHub. */
export function isSafeReleaseUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 300) return false;
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" && u.hostname === "github.com" && u.port === "" && u.username === "" && u.password === "" &&
      u.pathname.startsWith("/adryansf/tavern/")
    );
  } catch {
    return false;
  }
}

/** Espera antes da próxima procura automática depois de `failures` falhas seguidas. */
export function retryDelay(failures: number): number {
  if (failures <= 0) return CHECK_INTERVAL_MS;
  return Math.min(CHECK_INTERVAL_MS, RETRY_BASE_MS * 2 ** (failures - 1));
}

/** Aceita só as chaves conhecidas, com valores booleanos (o que vem da interface passa por aqui). */
export function sanitizePrefsPatch(raw: unknown): Partial<UpdatePrefs> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: Partial<UpdatePrefs> = {};
  if (typeof r.autoCheck === "boolean") out.autoCheck = r.autoCheck;
  if (typeof r.beta === "boolean") out.beta = r.beta;
  return Object.keys(out).length > 0 ? out : null;
}

/** Mensagem curta para a interface: primeira linha, sem a pilha. */
function shortError(err: unknown): string {
  const text = err instanceof Error ? err.message : typeof err === "string" ? err : "unknown error";
  return (text.split("\n")[0] ?? "").trim().slice(0, 240) || "unknown error";
}

/** Conteúdo do updater.json: as preferências e, no macOS, a versão do app em que o Squirrel recusou a assinatura. */
interface SavedFile {
  prefs: UpdatePrefs;
  macUnsignedVersion: string | null;
}

function readSaved(file: string): SavedFile {
  try {
    if (!existsSync(file)) return { prefs: { ...DEFAULT_PREFS }, macUnsignedVersion: null };
    const saved = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown> | null;
    const mac = saved && typeof saved === "object" ? saved.macUnsignedVersion : null;
    return {
      prefs: { ...DEFAULT_PREFS, ...(sanitizePrefsPatch(saved) ?? {}) },
      macUnsignedVersion: typeof mac === "string" && mac.length <= 64 ? mac : null,
    };
  } catch {
    return { prefs: { ...DEFAULT_PREFS }, macUnsignedVersion: null };
  }
}

export class UpdateController {
  private readonly deps: UpdaterDeps;
  private readonly log: UpdaterLog;
  private updater: UpdaterLike | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private started = false;
  private s: UpdateState;
  /** Versão do app em que o Squirrel.Mac recusou a assinatura (vale só enquanto o app continuar nessa versão). */
  private macUnsignedVersion: string | null;

  constructor(deps: UpdaterDeps) {
    this.deps = deps;
    this.log = deps.log ?? consoleLog;
    const saved = readSaved(deps.prefsFile);
    this.macUnsignedVersion = saved.macUnsignedVersion;
    const knownUnsigned = deps.platform === "darwin" && saved.macUnsignedVersion === deps.currentVersion;
    this.s = {
      status: deps.isPackaged ? "idle" : "disabled",
      currentVersion: deps.currentVersion,
      version: null,
      percent: null,
      releaseUrl: null,
      manualReason: !deps.isPackaged
        ? null
        : (detectManualReason(deps.platform, deps.env, deps.macSigned) ?? (knownUnsigned ? "mac-unsigned" : null)),
      error: null,
      lastCheckedAt: null,
      prefs: saved.prefs,
    };
  }

  state(): UpdateState {
    return { ...this.s, prefs: { ...this.s.prefs } };
  }

  /** Liga o atualizador (só no app empacotado) e agenda a primeira procura, se a procura automática estiver ligada. */
  start(): void {
    if (this.started || !this.deps.isPackaged) return;
    this.started = true;
    try {
      this.updater = this.deps.createUpdater(this.s.manualReason ? "manual" : "auto");
      this.configure(this.updater);
      this.deps.quitSignal?.on("before-quit-for-update", () => {
        this.log.info("quitting to install the update");
        this.deps.onQuitForUpdate?.();
      });
    } catch (e) {
      this.updater = null;
      this.log.error(`could not start: ${shortError(e)}`);
      this.set({ status: "error", error: shortError(e) });
      return;
    }
    if (this.s.prefs.autoCheck) this.schedule(STARTUP_DELAY_MS);
  }

  stop(): void {
    this.clearTimer();
  }

  /** Procura agora (botão "Verificar atualizações" e procuras agendadas). */
  async check(): Promise<UpdateState> {
    const up = this.updater;
    if (!up) return this.state();
    const busy = this.s.status === "checking" || this.s.status === "downloading" || this.s.status === "downloaded";
    if (busy) return this.state();
    this.set({ status: "checking", error: null, lastCheckedAt: Date.now() });
    try {
      const result = await up.checkForUpdates();
      // null = o atualizador está inativo (não deveria acontecer no app empacotado): volta ao estado neutro.
      if (result == null && this.s.status === "checking") this.set({ status: "idle" });
      // O download automático corre numa promessa à parte. Falhas chegam pelo evento "error"; sem este catch a
      // promessa rejeitada ficaria sem tratamento no processo principal. Rejeição sem evento (ex.: cancelado) vira erro.
      const download = (result as { downloadPromise?: unknown } | null)?.downloadPromise;
      if (download instanceof Promise) {
        download.catch((e: unknown) => {
          if (this.s.status === "downloading") this.onError(e);
        });
      }
    } catch (e) {
      // O electron-updater também emite "error" (tratado em onError); isto só cobre o caso de ele não emitir.
      if (this.s.status === "checking") this.onError(e);
    }
    return this.state();
  }

  /** "Reiniciar e atualizar". Instalação sem atualização automática: abre a página da versão. */
  installNow(): boolean {
    if (this.s.status === "manual") return this.openDownload();
    if (this.s.status !== "downloaded" || !this.updater) return false;
    try {
      // Quem marca o app como "saindo" é o evento "before-quit-for-update" (veja start): se o electron-updater não
      // conseguir instalar, nada é emitido e fechar a janela continua só escondendo o app na bandeja.
      this.updater.quitAndInstall(false, true);
      return true;
    } catch (e) {
      this.onError(e);
      return false;
    }
  }

  /** Abre a página da versão nova no navegador do sistema (só endereços do GitHub do Tavern). */
  openDownload(): boolean {
    const url = this.s.releaseUrl ?? releaseUrlFor(this.s.version);
    if (!isSafeReleaseUrl(url)) return false;
    this.deps.openExternal(url);
    return true;
  }

  setPrefs(raw: unknown): UpdateState {
    const patch = sanitizePrefsPatch(raw);
    if (!patch) return this.state();
    const prev = this.s.prefs;
    const prefs = { ...prev, ...patch };
    this.s.prefs = prefs;
    this.save();
    if (this.updater) {
      if (prefs.beta !== prev.beta) this.updater.allowPrerelease = this.allowPrerelease();
      if (prefs.autoCheck !== prev.autoCheck) {
        if (prefs.autoCheck) this.schedule(STARTUP_DELAY_MS);
        else this.clearTimer();
      }
    }
    this.emit();
    return this.state();
  }

  // ------------------------------------------------------------ interno

  private save(): void {
    const data = { ...this.s.prefs, ...(this.macUnsignedVersion ? { macUnsignedVersion: this.macUnsignedVersion } : {}) };
    try {
      mkdirSync(dirname(this.deps.prefsFile), { recursive: true });
      writeFileSync(this.deps.prefsFile, `${JSON.stringify(data, null, 2)}\n`);
    } catch (e) {
      this.log.warn(`could not save preferences: ${shortError(e)}`);
    }
  }

  private allowPrerelease(): boolean {
    return isPrerelease(this.deps.currentVersion) || this.s.prefs.beta;
  }

  private configure(up: UpdaterLike): void {
    const auto = !this.s.manualReason;
    up.autoDownload = auto;
    up.autoInstallOnAppQuit = auto;
    up.allowPrerelease = this.allowPrerelease();
    up.allowDowngrade = false;
    up.logger = this.log;
    up.on("checking-for-update", () => this.set({ status: "checking" }));
    up.on("update-available", (info: { version?: unknown }) => this.onAvailable(info));
    up.on("update-not-available", () => {
      this.failures = 0;
      this.set({ status: "up-to-date", version: null, percent: null, releaseUrl: null, error: null });
      this.scheduleNext();
    });
    up.on("download-progress", (p: { percent?: unknown }) => {
      const percent = typeof p?.percent === "number" && Number.isFinite(p.percent) ? Math.max(0, Math.min(100, Math.floor(p.percent))) : 0;
      if (this.s.status !== "downloading" || this.s.percent !== percent) this.set({ status: "downloading", percent });
    });
    up.on("update-downloaded", (info: { version?: unknown }) => {
      this.failures = 0;
      const version = typeof info?.version === "string" ? info.version : this.s.version;
      this.log.info(`update ${version} downloaded; installs on restart or quit`);
      this.set({ status: "downloaded", version, percent: 100, error: null });
    });
    up.on("error", (err: unknown) => this.onError(err));
  }

  private onAvailable(info: { version?: unknown }): void {
    this.failures = 0;
    const version = typeof info?.version === "string" ? info.version.slice(0, 64) : null;
    if (this.s.manualReason) {
      this.log.info(`update ${version} available (manual download)`);
      this.set({ status: "manual", version, percent: null, releaseUrl: releaseUrlFor(version), error: null });
      this.scheduleNext();
    } else {
      this.log.info(`update ${version} available; downloading`);
      this.set({ status: "downloading", version, percent: 0, error: null });
    }
  }

  private onError(err: unknown): void {
    if (this.updater && !this.s.manualReason && isUnsupportedMacError(this.deps.platform, err)) {
      // macOS sem assinatura (ou aberto do .dmg): não dá para se substituir. Passa a só avisar com o link.
      this.log.warn(`cannot self-update on this install, switching to manual download: ${shortError(err)}`);
      this.updater.autoDownload = false;
      this.updater.autoInstallOnAppQuit = false;
      const version = this.s.version;
      this.s.manualReason = "mac-unsigned";
      // Salva para esta versão do app: na próxima abertura nem baixa (um app novo, já atualizado à mão, tenta de novo).
      this.macUnsignedVersion = this.deps.currentVersion;
      this.save();
      if (version) this.set({ status: "manual", percent: null, releaseUrl: releaseUrlFor(version), error: null });
      else this.set({ status: "idle", percent: null, error: null });
      this.failures = 0;
      this.scheduleNext();
      return;
    }
    this.failures += 1;
    this.log.error(`update failed (${this.failures} in a row): ${shortError(err)}`);
    this.set({ status: "error", percent: null, error: shortError(err) });
    this.scheduleNext();
  }

  /** Próxima procura automática: intervalo normal, ou a espera crescente depois de falhas. */
  private scheduleNext(): void {
    if (!this.s.prefs.autoCheck) return;
    this.schedule(retryDelay(this.failures));
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.check().then(() => {
        // Procura que não terminou em evento (ex.: ocupado baixando): mantém o ciclo andando.
        if (!this.timer && this.s.prefs.autoCheck) this.schedule(retryDelay(this.failures));
      });
    }, ms);
    (this.timer as { unref?: () => void }).unref?.();
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private set(patch: Partial<UpdateState>): void {
    Object.assign(this.s, patch);
    this.emit();
  }

  private emit(): void {
    try {
      this.deps.onState?.(this.state());
    } catch (e) {
      this.log.warn(`state listener failed: ${shortError(e)}`);
    }
  }
}

/**
 * Canais IPC do atualizador (a interface só chega aqui pela janela principal; quem registra confere a origem).
 * Os argumentos vêm do renderer: nada além do formato esperado passa.
 */
export function updaterIpcHandlers(ctrl: UpdateController): Record<string, (...args: unknown[]) => unknown> {
  return {
    "updater:get": () => ctrl.state(),
    "updater:check": () => ctrl.check(),
    "updater:install": () => ctrl.installNow(),
    "updater:download": () => ctrl.openDownload(),
    "updater:prefs": (patch) => ctrl.setPrefs(patch),
  };
}
