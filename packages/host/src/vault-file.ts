/** Host-level vault header storage: <dataDir>/vault.json (one master password for every game). */
import { existsSync, readFileSync, renameSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { VaultHeader, VaultStorage } from "@tavern/core";

export function fileVaultStorage(dataDir: string): VaultStorage {
  const path = join(dataDir, "vault.json");
  let cache: VaultHeader | null | undefined;
  return {
    loadHeader() {
      if (cache !== undefined) return cache;
      cache = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as VaultHeader) : null;
      return cache;
    },
    saveHeader(h) {
      mkdirSync(dataDir, { recursive: true });
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify(h, null, 2), { mode: 0o600 });
      renameSync(tmp, path);
      cache = h;
    },
  };
}
