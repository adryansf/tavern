import { httpGetJson, isDict, Mutex, now, pyInt, truthy, type Dict } from "@tavern/core";
import { diskCache } from "./disk-cache.ts";

export const SITE = "https://pokeidle.io";
export const PACK = "/assets/asset-packs";
export const INDEX_TTL_S = 3600;
export const HIT_TTL_S = 6 * 3600;
export const MISS_TTL_S = 300; // "não existe" é reavaliado logo: o jogo adiciona looktypes a cada atualização
export const CACHE_MAX = 2000;
export const DISK_TTL_S = 7 * 24 * 3600; // no disco: o jogo raramente troca o quadro de um outfit
export const FETCH_TIMEOUT_S = 15;
export const FRONT = 3; // direção "de frente", a mesma que o jogo usa nos retratos

export function lookOf(pk: Dict | null): number | null {
  if (!pk) return null;
  return (truthy(pk.shiny) && truthy(pk.lookShiny) ? pk.lookShiny : pk.looktype) ?? null;
}

export function _localize(path: string): string {
  return path.startsWith("/assets-packs") ? PACK + path.slice("/assets-packs".length) : path;
}

/** Primeiro quadro da direção de frente (ou da primeira direção que existir). */
export function pickFrame(manifest: Dict): Dict | null {
  const byDir = new Map<number, Map<number, Dict>>();
  for (const [key, asset] of Object.entries(manifest.assets || {})) {
    const stem = key.split("/").at(-1)!.replace(/\.png$/, "");
    if (stem.endsWith("_template")) continue; // máscara de colorização, não é o desenho
    const numbers = stem.split("_").map(value => pyInt(value, NaN));
    const frame = isDict(asset) ? asset.frames?.[0] : null;
    if (numbers.length < 4 || numbers.some(Number.isNaN) || !isDict(frame) ||
      !["x", "y", "w", "h"].every(field => Object.hasOwn(frame, field))) continue;
    const frames = byDir.get(numbers[3]) ?? new Map<number, Dict>();
    frames.set(numbers[0], { page: Object.hasOwn(frame, "page") ? frame.page : 0,
      x: frame.x, y: frame.y, w: frame.w, h: frame.h });
    byDir.set(numbers[3], frames);
  }
  const frames = byDir.get(FRONT) ?? byDir.values().next().value;
  return frames?.get(Math.min(...frames.keys())) ?? null;
}

export class OutfitSprites {
  _index: Dict | null = null;
  _indexExp = 0;
  _cache = new Map<number, [number, Dict | null]>();
  _tasks = new Map<number, Promise<Dict | null>>();
  _indexLock = new Mutex();

  async _getJson(path: string): Promise<Dict> {
    return httpGetJson(SITE + path, { timeout: FETCH_TIMEOUT_S, signal: AbortSignal.timeout(FETCH_TIMEOUT_S * 1000) });
  }

  async _loadIndex(): Promise<Dict> {
    return this._indexLock.run(async () => {
      if (!this._index || this._indexExp < now()) {
        try {
          const index = await this._getJson(`${PACK}/outfits-index.json`);
          this._index = index.outfits || {};
          this._indexExp = now() + INDEX_TTL_S;
        } catch (error) {
          if (!this._index) throw error;
          this._indexExp = now() + 60; // mantém o último bom e tenta de novo logo
        }
      }
      return this._index!;
    });
  }

  async _resolve(looktype: number): Promise<Dict | null> {
    const entry = (await this._loadIndex())[looktype];
    if (!truthy(entry)) return null;
    const manifest = await this._getJson(_localize(entry.manifest));
    const cat = Object.values<Dict>(manifest.categories || {})[0];
    const frame = pickFrame(manifest);
    const pages = cat?.pages || [];
    if (!cat || !frame || frame.page >= pages.length) return null;
    const page = pages.at(frame.page);
    return { image: SITE + _localize(page.image), pageW: page.width, pageH: page.height,
      x: frame.x, y: frame.y, w: frame.w, h: frame.h };
  }

  async get(looktype: number): Promise<Dict | null> {
    const hit = this._cache.get(looktype);
    if (hit && hit[0] > now()) return hit[1];
    const pending = this._tasks.get(looktype);
    if (pending) return pending;
    const key = `outfits/${looktype}.json`;
    const remember = (data: Dict | null) => {
      if (this._cache.size >= CACHE_MAX) this._cache.delete(this._cache.keys().next().value!);
      this._cache.set(looktype, [now() + (data ? HIT_TTL_S : MISS_TTL_S), data]);
      return data;
    };
    const fresh = diskCache.readJson<Dict>(key, DISK_TTL_S);
    if (fresh && isDict(fresh.data)) return remember(fresh.data);
    const task = this._resolve(looktype)
      .then((data) => {
        if (data) diskCache.writeJson(key, data);
        return remember(data);
      })
      .catch((error) => {
        const stale = diskCache.readJson<Dict>(key); // sem internet: o último bom, mesmo velho
        if (stale && isDict(stale.data)) return remember(stale.data);
        throw error;
      })
      .finally(() => this._tasks.delete(looktype));
    this._tasks.set(looktype, task);
    return task;
  }
}
