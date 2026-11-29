/**
 * Runtime vault: holds the DEK in memory while unlocked.
 *
 * Header persistence is delegated to a `VaultStorage` (the game Store saves it in its settings table).
 * "Remember on this computer" is delegated to a `KeyKeeper` (Electron safeStorage / OS keychain);
 * when absent the user types the master password at every start.
 */
import { createHeader, open, rewrapHeader, seal, unlockHeader, VaultError, type VaultHeader } from "./crypto.ts";

export interface VaultStorage {
  loadHeader(): VaultHeader | null;
  saveHeader(h: VaultHeader): void;
}

/** Stores the raw DEK protected by the OS (DPAPI / Keychain / libsecret). */
export interface KeyKeeper {
  available(): boolean;
  save(dek: Uint8Array): void | Promise<void>;
  load(): Uint8Array | null | Promise<Uint8Array | null>;
  clear(): void | Promise<void>;
}

/** What stores use to encrypt individual fields. */
export interface SecretBox {
  seal(plain: string, aad: string): string;
  open(sealed: string, aad: string): string;
}

export type VaultStatus = "uninitialized" | "locked" | "unlocked";

export class Vault implements SecretBox {
  storage: VaultStorage;
  keeper: KeyKeeper | null;
  dek: Uint8Array | null = null;
  listeners = new Set<(s: VaultStatus) => void>();
  idleTimer: NodeJS.Timeout | null = null;
  /** seconds; 0 = never auto-lock */
  autoLockSeconds = 0;

  constructor(storage: VaultStorage, keeper: KeyKeeper | null = null) {
    this.storage = storage;
    this.keeper = keeper;
  }

  status(): VaultStatus {
    if (this.dek) return "unlocked";
    return this.storage.loadHeader() ? "locked" : "uninitialized";
  }

  onChange(l: (s: VaultStatus) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  emit(): void {
    const s = this.status();
    this.listeners.forEach((l) => l(s));
  }

  async initialize(password: string, opts: { remember?: boolean } = {}): Promise<void> {
    if (this.storage.loadHeader()) throw new VaultError("vault already initialized");
    if (password.length < 8) throw new VaultError("password too short");
    const { header, dek } = await createHeader(password);
    this.storage.saveHeader(header);
    this.dek = dek;
    if (opts.remember && this.keeper?.available()) await this.keeperCall(() => this.keeper!.save(new Uint8Array(dek)));
    this.touch();
    this.emit();
  }

  async unlock(password: string, opts: { remember?: boolean } = {}): Promise<void> {
    const header = this.storage.loadHeader();
    if (!header) throw new VaultError("vault not initialized");
    this.dek = await unlockHeader(password, header);
    // "Lembrar" desmarcado no login esquece a chave guardada (senão o app destrancaria sozinho para sempre).
    if (this.keeper?.available()) await this.keeperCall(() => (opts.remember ? this.keeper!.save(new Uint8Array(this.dek!)) : this.keeper!.clear()));
    this.touch();
    this.emit();
  }

  /** Try the OS-protected key ("remember on this computer"). */
  async unlockFromKeeper(): Promise<boolean> {
    const header = this.storage.loadHeader();
    if (!header || !this.keeper?.available()) return false;
    let dek: Uint8Array | null;
    try {
      // Pode falhar (chaveiro do SO trocou, arquivo corrompido): cai para a senha em vez de derrubar o core.
      dek = await this.keeper.load();
      if (!dek) return false;
      open(dek, header.check, "vault:check");
    } catch {
      await this.keeperCall(() => this.keeper!.clear());
      return false;
    }
    this.dek = new Uint8Array(dek); // cópia própria: lock() zera este buffer
    this.touch();
    this.emit();
    return true;
  }

  async changePassword(current: string, next: string): Promise<void> {
    const header = this.storage.loadHeader();
    if (!header) throw new VaultError("vault not initialized");
    if (next.length < 8) throw new VaultError("password too short");
    const dek = await unlockHeader(current, header);
    this.storage.saveHeader(await rewrapHeader(dek, next));
    this.dek = dek;
    this.emit();
  }

  /** Keeper failures (OS keyring) must not break unlocking with the password. */
  async keeperCall(fn: () => void | Promise<void>): Promise<void> {
    try {
      await fn();
    } catch {
      /* best effort */
    }
  }

  async forget(): Promise<void> {
    await this.keeper?.clear();
  }

  lock(): void {
    this.dek?.fill(0);
    this.dek = null;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    this.emit();
  }

  /** Reset the auto-lock countdown (call on user activity). */
  touch(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    if (this.autoLockSeconds > 0 && this.dek) {
      this.idleTimer = setTimeout(() => this.lock(), this.autoLockSeconds * 1000);
      this.idleTimer.unref?.();
    }
  }

  key(): Uint8Array {
    if (!this.dek) throw new VaultError("vault is locked");
    return this.dek;
  }

  seal(plain: string, aad: string): string {
    return seal(this.key(), plain, aad);
  }

  open(sealed: string, aad: string): string {
    return open(this.key(), sealed, aad);
  }
}

/** In-memory SecretBox for tests (no encryption). */
export const plainBox: SecretBox = { seal: (p) => p, open: (s) => s };
