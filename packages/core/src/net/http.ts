/** HTTP client with redirect following and JSON helpers. */
import http from "node:http";
import https from "node:https";

export interface HttpOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer | Uint8Array | null;
  /** seconds */
  timeout?: number;
  signal?: AbortSignal;
  /** Tamanho máximo do corpo da resposta (bytes). Padrão: DEFAULT_MAX_BYTES. */
  maxBytes?: number;
}

export const DEFAULT_MAX_BYTES = 32 * 1024 * 1024;
/** Cabeçalhos com credenciais: não seguem um redirecionamento para outra origem. */
const CREDENTIAL_HEADERS = new Set(["authorization", "cookie", "proxy-authorization"]);

export interface HttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  text(): string;
  json<T = any>(): T;
  ok: boolean;
}

/**
 * Follows up to 5 redirects (aiohttp default behaviour); 303 and POST->GET on 301/302 drop the body.
 * Never follows https -> http, and drops credential headers when the redirect leaves the origin.
 */
export async function httpRequest(url: string, opts: HttpOptions = {}): Promise<HttpResponse> {
  let current = url;
  let o = opts;
  for (let i = 0; i < 6; i++) {
    const r = await httpRequestOnce(current, o);
    const loc = r.headers.location;
    if (![301, 302, 303, 307, 308].includes(r.status) || !loc || i === 5) return r;
    const from = new URL(current);
    const next = new URL(loc, current);
    if (next.protocol !== "http:" && next.protocol !== "https:") throw new Error(`redirect to unsupported scheme ${next.protocol}`);
    if (from.protocol === "https:" && next.protocol !== "https:") throw new Error("redirect from https to http refused");
    if (next.origin !== from.origin && o.headers) {
      o = { ...o, headers: Object.fromEntries(Object.entries(o.headers).filter(([k]) => !CREDENTIAL_HEADERS.has(k.toLowerCase()))) };
    }
    current = next.toString();
    if (r.status === 303 || ((r.status === 301 || r.status === 302) && (o.method ?? "GET") !== "GET")) {
      o = { ...o, method: "GET", body: null };
    }
  }
  throw new Error("unreachable");
}

function httpRequestOnce(url: string, opts: HttpOptions = {}): Promise<HttpResponse> {
  const u = new URL(url);
  const mod = u.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(
      u,
      {
        method: opts.method ?? "GET",
        headers: { "user-agent": "Tavern/1.0", ...(opts.headers ?? {}) },
        timeout: (opts.timeout ?? 15) * 1000,
        signal: opts.signal,
      },
      (res) => {
        const chunks: Buffer[] = [];
        const max = opts.maxBytes ?? DEFAULT_MAX_BYTES;
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > max) {
            req.destroy(Object.assign(new Error(`response larger than ${max} bytes`), { name: "ResponseTooLarge" }));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          const body = Buffer.concat(chunks);
          const status = res.statusCode ?? 0;
          resolve({
            status,
            headers: res.headers,
            body,
            ok: status >= 200 && status < 300,
            text: () => body.toString("utf8"),
            json: () => JSON.parse(body.toString("utf8")),
          });
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { name: "TimeoutError" })));
    req.on("error", reject);
    if (opts.body != null) req.write(opts.body);
    req.end();
  });
}

export const httpGetJson = async <T = any>(url: string, opts: HttpOptions = {}): Promise<T> => {
  const r = await httpRequest(url, opts);
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json<T>();
};
