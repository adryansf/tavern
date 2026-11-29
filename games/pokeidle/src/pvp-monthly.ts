import { isDict, monotonic, now, pyInt, TimeoutError, withTimeout, type Dict } from "@tavern/core";

export const TTL_S = 60;
export const TIMEOUT_S = 8;
export const PAGES_MAX = 30; // o jogo mostra até 25 páginas de 100 linhas

interface MonthlyConnection {
  acc: { index: number };
  sendFrame(frame: Dict): Promise<unknown>;
}

/** Top PVP mensal com cache por conta e página, porque `eu` é da conta que perguntou. */
export class MonthlyCache {
  _data = new Map<string, Dict>();
  _waiters = new Map<string, Array<(data: Dict | null) => void>>();

  handleFrame(conn: MonthlyConnection, msg: Dict): void {
    const acc = pyInt(conn?.acc?.index || 0);
    const tabela = isDict(msg.tabela) ? msg.tabela : {};
    const page = Math.max(0, pyInt(tabela.pagina || 0, 0));
    if (msg.erro) {
      // sem página no erro: libera quem espera por esta conta
      for (const key of this._waiters.keys()) {
        if (key.startsWith(`${acc}:`)) this._resolve(key, null);
      }
      return;
    }
    const { t, ...data } = msg;
    data.at = pyInt(now() * 1000);
    const key = `${acc}:${page}`;
    this._data.set(key, { ...data, _t: monotonic() });
    this._resolve(key, data);
  }

  _resolve(key: string, data: Dict | null): void {
    const waiters = this._waiters.get(key);
    this._waiters.delete(key);
    for (const resolve of waiters ?? []) resolve(data);
  }

  cached(acc: number, page: number): Dict | null {
    const hit = this._data.get(`${acc}:${page}`);
    if (!hit || monotonic() - hit._t >= TTL_S) return null;
    const { _t, ...data } = hit;
    return data;
  }

  async get(conn: MonthlyConnection, page: number): Promise<Dict | null> {
    const acc = pyInt(conn.acc.index);
    page = Math.max(0, Math.min(PAGES_MAX, page));
    const hit = this.cached(acc, page);
    if (hit) return hit;
    const key = `${acc}:${page}`;
    const pending = this._waiters.get(key);
    const waiters = pending ?? [];
    this._waiters.set(key, waiters);
    const result = new Promise<Dict | null>(resolve => waiters.push(resolve));
    if (!pending) {
      try {
        await conn.sendFrame({ t: "pvp.mensal", pagina: page });
      } catch {
        if (this._waiters.get(key) === waiters) this._resolve(key, null);
      }
    }
    try {
      return await withTimeout(result, TIMEOUT_S);
    } catch (error) {
      if (!(error instanceof TimeoutError)) throw error;
      if (this._waiters.get(key) === waiters) this._waiters.delete(key);
      return null;
    }
  }
}
