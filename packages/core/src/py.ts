/**
 * Numeric/collection helpers with the exact semantics the game logic relies on (banker's rounding,
 * truncating int(), floor division, comma thousands...). Prefer them over the JS builtins in game code.
 */

export type Dict = Record<string, any>;

/** Python 3 round(): half to even, optional ndigits. */
export function pyRound(x: number, ndigits = 0): number {
  if (!Number.isFinite(x)) return x;
  const m = 10 ** ndigits;
  const v = x * m;
  const r = Math.round(v);
  // exact half: choose the even neighbour
  if (Math.abs(v % 1) === 0.5) {
    const lower = Math.floor(v);
    const even = lower % 2 === 0 ? lower : lower + 1;
    return even / m;
  }
  return r / m;
}

/** Python int(x) on a float: truncates toward zero. Accepts numeric strings like int("12"). */
export function pyInt(x: unknown, fallback?: number): number {
  if (typeof x === "boolean") return x ? 1 : 0;
  if (typeof x === "number") {
    if (!Number.isFinite(x)) {
      if (fallback !== undefined) return fallback;
      throw new TypeError(`cannot convert ${x} to int`);
    }
    return Math.trunc(x);
  }
  if (typeof x === "string" && /^\s*[-+]?\d+\s*$/.test(x)) return parseInt(x, 10);
  if (fallback !== undefined) return fallback;
  throw new TypeError(`invalid literal for int(): ${String(x)}`);
}

/** Python float(x). */
export function pyFloat(x: unknown, fallback?: number): number {
  if (typeof x === "boolean") return x ? 1 : 0;
  if (typeof x === "number") return x;
  if (typeof x === "string" && x.trim() !== "") {
    const v = Number(x);
    if (!Number.isNaN(v)) return v;
  }
  if (fallback !== undefined) return fallback;
  throw new TypeError(`could not convert to float: ${String(x)}`);
}

/** Python `a // b`. */
export const floorDiv = (a: number, b: number): number => Math.floor(a / b);

/** Python `a % b` (result has the sign of b). */
export const pyMod = (a: number, b: number): number => ((a % b) + b) % b;

/** Python truthiness (empty list/dict/string, 0, None are falsy). */
export function truthy<T>(v: T): v is NonNullable<T> {
  if (v === null || v === undefined || v === false || v === 0 || v === "") return false;
  if (Number.isNaN(v)) return false;
  if (Array.isArray(v)) return v.length > 0;
  if (v instanceof Map || v instanceof Set) return v.size > 0;
  if (typeof v === "object") return Object.keys(v as object).length > 0;
  return true;
}

/** isinstance(v, int) (bool excluded). */
export const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
/** isinstance(v, (int, float)) without bool. */
export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** isinstance(v, dict). */
export const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);

/** f"{n:,}" -> "1,234,567" (Python's thousands separator is always a comma). */
export function fmtThousands(n: number, decimals = 0): string {
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, frac] = fixed.split(".");
  const withSep = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (n < 0 ? "-" : "") + withSep + (frac ? `.${frac}` : "");
}

/** sum() */
export const sum = (xs: Iterable<number>): number => {
  let s = 0;
  for (const x of xs) s += x;
  return s;
};

/** Python's `sorted(xs, key=..., reverse=...)` (stable, returns a new array). */
export function sorted<T>(xs: Iterable<T>, key?: (x: T) => number | string | (number | string)[], reverse = false): T[] {
  const arr = [...xs];
  const k = key ?? ((x: T) => x as unknown as number);
  const cmp = (a: unknown, b: unknown): number => {
    if (Array.isArray(a) && Array.isArray(b)) {
      for (let i = 0; i < Math.min(a.length, b.length); i++) {
        const c = cmp(a[i], b[i]);
        if (c !== 0) return c;
      }
      return a.length - b.length;
    }
    return (a as number) < (b as number) ? -1 : (a as number) > (b as number) ? 1 : 0;
  };
  arr.sort((a, b) => (reverse ? -1 : 1) * cmp(k(a), k(b)));
  return arr;
}
