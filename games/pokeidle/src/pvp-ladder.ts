import { monotonic, now, pyInt, TimeoutError, withTimeout, type Dict } from "@tavern/core";

export const TTL_S = 60;
export const TIMEOUT_S = 8;
export const PAGES_MAX = 10;

interface LadderConnection {
  sendFrame(frame: Dict): Promise<unknown>;
}

/** Tabela do PVP compartilhada entre as contas. */
export class LadderCache {
  _pages = new Map<number, Dict>();
  _waiters = new Map<number, Array<(data: Dict | null) => void>>();
  week = "";

  handleFrame(_conn: unknown, msg: Dict): void {
    const page = Math.max(1, Math.min(PAGES_MAX, pyInt(msg.pagina || 1, 1)));
    if (msg.erro) {
      this._resolve(page, null);
      return;
    }
    const week = String(msg.semana || "");
    if (week && week !== this.week) {
      this._pages.clear();
      this.week = week;
    }
    const pages = Math.max(1, Math.min(PAGES_MAX, pyInt(msg.paginas || 1, 1)));
    const rows = (msg.linhas || []).filter((r: unknown) => Array.isArray(r) && r.length >= 7)
      .map(([pos, nick, tier, division, points, wins, losses]: unknown[]) => (
        { pos, nick, tier, division, points, wins, losses }
      ));
    const data = { page, pages, week, rows, at: pyInt(now() * 1000) };
    this._pages.set(page, { ...data, _t: monotonic() });
    this._resolve(page, data);
  }

  _resolve(page: number, data: Dict | null): void {
    const waiters = this._waiters.get(page);
    this._waiters.delete(page);
    for (const resolve of waiters ?? []) resolve(data);
  }

  cached(page: number): Dict | null {
    const hit = this._pages.get(page);
    if (!hit || monotonic() - hit._t >= TTL_S) return null;
    const { _t, ...data } = hit;
    return data;
  }

  async get(page: number, conn: LadderConnection): Promise<Dict | null> {
    page = Math.max(1, Math.min(PAGES_MAX, page));
    const hit = this.cached(page);
    if (hit) return hit;
    const pending = this._waiters.get(page);
    const waiters = pending ?? [];
    this._waiters.set(page, waiters);
    const result = new Promise<Dict | null>(resolve => waiters.push(resolve));
    if (!pending) {
      try {
        await conn.sendFrame({ t: "pvp.tabela", pagina: page });
      } catch {
        if (this._waiters.get(page) === waiters) this._resolve(page, null);
      }
    }
    try {
      return await withTimeout(result, TIMEOUT_S);
    } catch (error) {
      if (!(error instanceof TimeoutError)) throw error;
      if (this._waiters.get(page) === waiters) this._waiters.delete(page);
      return null;
    }
  }
}
