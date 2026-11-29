/**
 * Cache em disco das imagens e índices de sprite baixados do pokeidle.io (pasta `<dados>/cache`).
 *
 * A memória do núcleo some a cada abertura do app; com isto os sprites de espécie, os outfits e o atlas de retratos
 * aparecem na hora e continuam disponíveis sem internet. Qualquer erro de disco só desliga o cache (nunca derruba nada).
 * Sem pasta configurada (testes, servidor sem `dataDir`) o cache fica desligado.
 */
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createLogger } from "@tavern/core";

const log = createLogger("disk_cache");
const SAFE = /^[a-z0-9][a-z0-9/_.-]{0,120}$/;

export class DiskCache {
  dir: string | null;
  constructor(dir: string | null = null) {
    this.dir = dir;
  }

  setDir(dir: string | null): void {
    this.dir = dir;
  }

  _path(key: string): string | null {
    if (!this.dir || !SAFE.test(key) || key.includes("..")) return null;
    return join(this.dir, key);
  }

  /** Conteúdo e idade (s) do arquivo; null se não existe ou é mais velho que `maxAgeS`. */
  readBuf(key: string, maxAgeS = Infinity): { data: Buffer; ageS: number } | null {
    const p = this._path(key);
    if (!p) return null;
    try {
      const ageS = (Date.now() - statSync(p).mtimeMs) / 1000;
      if (ageS > maxAgeS) return null;
      return { data: readFileSync(p), ageS };
    } catch {
      return null;
    }
  }

  writeBuf(key: string, data: Buffer | string): void {
    const p = this._path(key);
    if (!p) return;
    try {
      mkdirSync(dirname(p), { recursive: true });
      const tmp = `${p}.${process.pid}.tmp`;
      writeFileSync(tmp, data);
      renameSync(tmp, p); // troca atômica: quem lê nunca vê arquivo pela metade
    } catch (e) {
      log.debug(`não deu para gravar ${key} no cache`, e);
    }
  }

  readJson<T = unknown>(key: string, maxAgeS = Infinity): { data: T; ageS: number } | null {
    const hit = this.readBuf(key, maxAgeS);
    if (!hit) return null;
    try {
      return { data: JSON.parse(hit.data.toString("utf8")) as T, ageS: hit.ageS };
    } catch {
      return null;
    }
  }

  writeJson(key: string, data: unknown): void {
    this.writeBuf(key, JSON.stringify(data));
  }
}

/** Instância do app; `createRuntime` aponta para `<dataDir>/cache`. */
export const diskCache = new DiskCache();
