/**
 * SQLite access via the built-in `node:sqlite` (no native addon to rebuild for Electron).
 * Small API: execute/fetchone/fetchall + transactions.
 */
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type Row = Record<string, any>;
export type Params = SQLInputValue[] | Record<string, SQLInputValue>;

export class Db {
  raw: DatabaseSync;
  path: string;

  constructor(path: string) {
    this.path = path;
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.raw = new DatabaseSync(path);
    this.raw.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  run(sql: string, params: Params = []): { changes: number; lastInsertRowid: number } {
    const st = this.raw.prepare(sql);
    const r = Array.isArray(params) ? st.run(...params) : st.run(params);
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
  }

  get<T = Row>(sql: string, params: Params = []): T | undefined {
    const st = this.raw.prepare(sql);
    return (Array.isArray(params) ? st.get(...params) : st.get(params)) as T | undefined;
  }

  all<T = Row>(sql: string, params: Params = []): T[] {
    const st = this.raw.prepare(sql);
    return (Array.isArray(params) ? st.all(...params) : st.all(params)) as T[];
  }

  /** `with self._db:` — runs fn inside BEGIN/COMMIT (ROLLBACK on error). Nested calls join the outer one. */
  depth = 0;
  tx<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.raw.exec("BEGIN");
    this.depth++;
    try {
      const out = fn();
      this.raw.exec("COMMIT");
      return out;
    } catch (e) {
      this.raw.exec("ROLLBACK");
      throw e;
    } finally {
      this.depth--;
    }
  }

  close(): void {
    this.raw.close();
  }
}
