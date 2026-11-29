/**
 * Transport-agnostic HTTP-like router, served over Electron IPC (desktop).
 *
 * Handlers return a JSON-serialisable value (status 200), a `Res` (custom status/headers),
 * or throw `HttpError(status, detail)` -> body `{ "detail": detail }`.
 */
import { createLogger } from "./log.ts";

const log = createLogger("router");
export interface Req {
  method: string;
  path: string;
  /** Path parameters from `:name` segments. */
  params: Record<string, string>;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: any;
  /** Free slot for middleware (e.g. auth session). */
  state: Record<string, unknown>;
}

export class Res {
  status: number;
  body: unknown;
  headers: Record<string, string>;
  constructor(status: number, body: unknown, headers: Record<string, string> = {}) {
    this.status = status;
    this.body = body;
    this.headers = headers;
  }
}

export const json = (status: number, body: unknown, headers?: Record<string, string>): Res =>
  new Res(status, body, headers);

export class HttpError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, detail: unknown = null) {
    super(typeof detail === "string" ? detail : `HTTP ${status}`);
    this.status = status;
    this.detail = detail;
  }
}

export type Handler = (req: Req) => unknown | Promise<unknown>;
export type Middleware = (req: Req, next: () => Promise<Res>) => Promise<Res>;

interface Route {
  method: string;
  pattern: string;
  re: RegExp;
  keys: string[];
  handler: Handler;
}

function compile(pattern: string): { re: RegExp; keys: string[] } {
  const keys: string[] = [];
  const src = pattern
    .split("/")
    .map((seg) => {
      if (seg.startsWith(":")) {
        keys.push(seg.slice(1));
        return "([^/]+)";
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return { re: new RegExp(`^${src}/?$`), keys };
}

export class Router {
  routes: Route[] = [];
  middlewares: Middleware[] = [];

  use(mw: Middleware): this {
    this.middlewares.push(mw);
    return this;
  }

  add(method: string, pattern: string, handler: Handler): this {
    const { re, keys } = compile(pattern);
    this.routes.push({ method: method.toUpperCase(), pattern, re, keys, handler });
    return this;
  }
  get(p: string, h: Handler) { return this.add("GET", p, h); }
  post(p: string, h: Handler) { return this.add("POST", p, h); }
  put(p: string, h: Handler) { return this.add("PUT", p, h); }
  patch(p: string, h: Handler) { return this.add("PATCH", p, h); }
  delete(p: string, h: Handler) { return this.add("DELETE", p, h); }

  /** Mount every route of another router (optionally under a prefix). */
  include(other: Router, prefix = ""): this {
    for (const r of other.routes) this.add(r.method, prefix + r.pattern, r.handler);
    return this;
  }

  match(method: string, path: string): { route: Route; params: Record<string, string> } | null {
    let pathMatched = false;
    for (const route of this.routes) {
      const m = route.re.exec(path);
      if (!m) continue;
      pathMatched = true;
      if (route.method !== method.toUpperCase()) continue;
      const params: Record<string, string> = {};
      for (const [i, k] of route.keys.entries()) {
        try {
          params[k] = decodeURIComponent(m[i + 1]!);
        } catch {
          throw new HttpError(400, "Bad path");
        }
      }
      return { route, params };
    }
    if (pathMatched) throw new HttpError(405, "Method Not Allowed");
    return null;
  }

  async handle(input: Partial<Req> & { method: string; path: string }): Promise<Res> {
    const req: Req = {
      params: {},
      query: {},
      headers: {},
      body: undefined,
      state: {},
      ...input,
    };
    const run = async (): Promise<Res> => {
      const found = this.match(req.method, req.path);
      if (!found) throw new HttpError(404, "Not Found");
      req.params = found.params;
      const out = await found.route.handler(req);
      return out instanceof Res ? out : new Res(200, out ?? null);
    };
    const chain = this.middlewares.reduceRight<() => Promise<Res>>(
      (next, mw) => () => mw(req, next),
      run,
    );
    try {
      return await chain();
    } catch (e) {
      if (e instanceof HttpError) return new Res(e.status, { detail: e.detail });
      // Sem isto, um handler que quebra vira só "Internal Server Error" na tela, sem stack em lugar nenhum.
      log.exception(`${req.method} ${req.path} falhou`, e);
      return new Res(500, { detail: "Internal Server Error" });
    }
  }
}
