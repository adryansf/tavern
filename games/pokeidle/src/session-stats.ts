import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createLogger, isDict, monotonic, pyInt, type Dict } from "@tavern/core";

const log = createLogger("session_stats");

// chave exposta no snapshot -> itemIds somados
export const TRACKED: Record<string, ReadonlySet<number>> = {
  boss: new Set([70000]), key: new Set([70011]), shinyStone: new Set([70012]), bike: new Set([70013]),
};
export const ITEM_LABELS: Record<string, string> = {
  boss: "Bronze Boss Token", key: "Fragmento de Chave", shinyStone: "Fragmento de Shiny Stone",
  bike: "Fragmento de Bicicleta",
};

export function _counts(estado: Dict): Record<string, number> {
  const items = estado.items || {};
  return Object.fromEntries(Object.entries(TRACKED).map(([key, ids]) => {
    let total = 0;
    for (const id of ids) total += pyInt(items[id] || 0, 0);
    return [key, total];
  }));
}

export class SessionItems {
  gained: Record<string, number> = Object.fromEntries(Object.keys(TRACKED).map(k => [k, 0]));
  _last: Record<string, number> | null = null;

  /** Novo baseline (welcome); mantém o acumulado. */
  reset(estado: Dict): void {
    this._last = _counts(estado);
  }

  update(estado: Dict): void {
    const current = _counts(estado);
    if (this._last) {
      for (const [key, value] of Object.entries(current)) {
        if (value > this._last[key]) this.gained[key] += value - this._last[key];
      }
    }
    this._last = current;
  }
}

export function huntIsOutland(hunts: unknown[], slug: string | null): boolean | null {
  const hunt = hunts.find(h => isDict(h) && (h.slug ?? null) === slug);
  if (!isDict(hunt) || !(hunt.area || hunt.regiao)) return null;
  return [hunt.area, hunt.regiao].some(v => String(v || "").toLowerCase().startsWith("outland"));
}

interface Encounter {
  name: unknown;
  seen: boolean;
  captured: boolean;
  failed: number | null;
  time: number;
}

/** Conta resultados por slot e associa uma fuga à tentativa falha correspondente. */
export class ShinyTracker {
  encounters = new Map<unknown, Encounter>();
  seen = 0;
  captured = 0;

  handle(event: Dict): [boolean, boolean] {
    const now = monotonic();
    for (const [key, value] of this.encounters) {
      if (now - value.time >= 60) this.encounters.delete(key);
    }
    const { k: kind, slot } = event;
    const fresh = { name: event.nome ?? null, seen: false, captured: false, failed: null, time: now };
    if (kind === "morte" && event.quem === "selvagem" && slot != null) {
      this.encounters.set(slot, fresh);
    } else if (kind === "bola" && slot != null) {
      const encounter = this.encounters.get(slot) ?? fresh;
      encounter.time = now;
      const shiny = event.shiny === true;
      const success = event.sucesso === true;
      const seen = shiny && !encounter.seen;
      const captured = shiny && success && !encounter.captured;
      encounter.seen ||= shiny;
      encounter.captured ||= captured;
      encounter.failed = shiny && !success ? now : null;
      this.encounters.set(slot, encounter);
      this.seen += Number(seen);
      this.captured += Number(captured);
      return [seen, captured];
    } else if (kind === "fugiu" && event.shiny === true) {
      const fold = (value: unknown) => String(value || "").trim().toUpperCase().toLowerCase();
      const name = fold(event.nome);
      const matches = [...this.encounters].filter(([key, e]) => e.seen && e.failed !== null &&
        now - e.failed < 10 && (slot != null
          ? key === slot && (!e.name || fold(e.name) === name)
          : name && e.name && fold(e.name) === name));
      if (matches.length === 1) matches[0][1].failed = null;
      else {
        this.seen++;
        return [true, false];
      }
    }
    return [false, false];
  }
}

/** Persiste a sessão de cada conta com escrita atômica. */
export class SessionStore {
  static _shared: SessionStore | null = null;
  path: string;
  _data: Dict = {};

  constructor(path: string | null = null) {
    this.path = path || process.env.SESSION_FILE || join(process.cwd(), "session_state.json");
    try {
      const loaded: unknown = JSON.parse(readFileSync(this.path, "utf8"));
      if (isDict(loaded)) this._data = loaded;
    } catch (error) {
      if (error.code !== "ENOENT") log.warn("session_state ilegível; começando do zero", error);
    }
  }

  static shared(): SessionStore {
    return this._shared ??= new this();
  }

  get(key: string): Dict | null {
    const value = Object.hasOwn(this._data, key) ? this._data[key] : null;
    return isDict(value) ? value : null;
  }

  delete(key: string): void {
    if (!Object.hasOwn(this._data, key)) return;
    const value = this._data[key];
    delete this._data[key];
    if (value !== null) this._write();
  }

  save(key: string, startedAt: number | null, gained: Record<string, number>, shinies: Dict | null = null): void {
    this._data = { ...this._data, [key]: { started_at: startedAt, gained: { ...gained }, shinies: { ...shinies } } };
    this._write();
  }

  _write(): void {
    const temp = join(dirname(this.path), `${randomUUID()}.tmp`);
    try {
      writeFileSync(temp, JSON.stringify(this._data), { flag: "wx", mode: 0o600 });
      renameSync(temp, this.path);
    } catch (error) {
      log.warn(`não consegui gravar ${this.path}`, error);
      try { rmSync(temp, { force: true }); } catch { /* erro de escrita já registrado */ }
    }
  }
}
