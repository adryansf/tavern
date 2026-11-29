/**
 * Envelope encryption for account secrets.
 *   master password --Argon2id--> KEK --wraps--> DEK (random 256-bit)
 *   each secret field: XChaCha20-Poly1305(DEK, random 24-byte nonce, AAD = field context)
 * Sealed string format: "v1.<base64url(nonce|ciphertext+tag)>"
 */
import { argon2id } from "hash-wasm";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { randomBytes, timingSafeEqual } from "node:crypto";

export interface KdfParams {
  alg: "argon2id";
  /** KiB */
  memory: number;
  iterations: number;
  parallelism: number;
  salt: string; // base64url
}

export interface VaultHeader {
  version: 1;
  kdf: KdfParams;
  /** DEK sealed with the KEK (AAD "vault:dek"). */
  wrappedDek: string;
  /** Sealed constant used to verify the password quickly. */
  check: string;
}

export const DEFAULT_KDF = { memory: 64 * 1024, iterations: 3, parallelism: 1 };

const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64url");
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));
const enc = new TextEncoder();
const dec = new TextDecoder();

export class VaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VaultError";
  }
}

export async function deriveKek(password: string, kdf: KdfParams): Promise<Uint8Array> {
  if (kdf.alg !== "argon2id") throw new VaultError(`unsupported kdf ${kdf.alg}`);
  return argon2id({
    password: password.normalize("NFKC"),
    salt: unb64(kdf.salt),
    iterations: kdf.iterations,
    memorySize: kdf.memory,
    parallelism: kdf.parallelism,
    hashLength: 32,
    outputType: "binary",
  });
}

export function sealBytes(key: Uint8Array, plain: Uint8Array, aad: string): string {
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(key, nonce, enc.encode(aad)).encrypt(plain);
  const out = new Uint8Array(nonce.length + ct.length);
  out.set(nonce, 0);
  out.set(ct, nonce.length);
  return `v1.${b64(out)}`;
}

export function openBytes(key: Uint8Array, sealed: string, aad: string): Uint8Array {
  if (!sealed.startsWith("v1.")) throw new VaultError("unknown sealed format");
  const raw = unb64(sealed.slice(3));
  if (raw.length < 24 + 16) throw new VaultError("sealed value too short");
  try {
    return xchacha20poly1305(key, raw.subarray(0, 24), enc.encode(aad)).decrypt(raw.subarray(24));
  } catch {
    throw new VaultError("decryption failed (wrong key or tampered data)");
  }
}

export const seal = (key: Uint8Array, plain: string, aad: string): string => sealBytes(key, enc.encode(plain), aad);
export const open = (key: Uint8Array, sealed: string, aad: string): string => dec.decode(openBytes(key, sealed, aad));

export const isSealed = (v: unknown): v is string => typeof v === "string" && v.startsWith("v1.");

// Texto selado no cabeçalho para conferir a senha.
const CHECK = "tavern-vault";

export async function createHeader(
  password: string,
  params = DEFAULT_KDF,
): Promise<{ header: VaultHeader; dek: Uint8Array }> {
  const kdf: KdfParams = { alg: "argon2id", ...params, salt: b64(randomBytes(16)) };
  const kek = await deriveKek(password, kdf);
  const dek = new Uint8Array(randomBytes(32));
  const header: VaultHeader = {
    version: 1,
    kdf,
    wrappedDek: sealBytes(kek, dek, "vault:dek"),
    check: seal(dek, CHECK, "vault:check"),
  };
  kek.fill(0);
  return { header, dek };
}

export async function unlockHeader(password: string, header: VaultHeader): Promise<Uint8Array> {
  const kek = await deriveKek(password, header.kdf);
  try {
    const dek = openBytes(kek, header.wrappedDek, "vault:dek");
    const check = enc.encode(open(dek, header.check, "vault:check"));
    const want = enc.encode(CHECK);
    if (check.length !== want.length || !timingSafeEqual(check, want)) throw new VaultError("bad check");
    return dek;
  } catch {
    throw new VaultError("wrong password");
  } finally {
    kek.fill(0);
  }
}

/** Re-wrap the same DEK with a new password (data stays encrypted with the same DEK). */
export async function rewrapHeader(dek: Uint8Array, newPassword: string, params = DEFAULT_KDF): Promise<VaultHeader> {
  const kdf: KdfParams = { alg: "argon2id", ...params, salt: b64(randomBytes(16)) };
  const kek = await deriveKek(newPassword, kdf);
  const header: VaultHeader = {
    version: 1,
    kdf,
    wrappedDek: sealBytes(kek, dek, "vault:dek"),
    check: seal(dek, CHECK, "vault:check"),
  };
  kek.fill(0);
  return header;
}
