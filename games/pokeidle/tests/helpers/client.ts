/**
 * Cliente de teste: chama `router.handle()` direto, com query string no caminho e cabeçalhos.
 */
import type { Res, Router } from "@tavern/core";

export interface CallOpts {
  json?: unknown;
  headers?: Record<string, string>;
}

export interface TestRes {
  status: number;
  body: any;
  headers: Record<string, string>;
  /** JSON.stringify(body) — para `assert TOKEN not in r.text`. */
  text: string;
  json(): any;
}

export class TestClient {
  router: Router;

  constructor(router: Router) {
    this.router = router;
  }

  async request(method: string, url: string, o: CallOpts = {}): Promise<TestRes> {
    const u = new URL(url, "http://testserver");
    const query: Record<string, string> = {};
    u.searchParams.forEach((v, k) => (query[k] = v));
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(o.headers ?? {})) headers[k.toLowerCase()] = v;
    const res: Res = await this.router.handle({
      method,
      path: decodeURIComponent(u.pathname),
      query,
      headers,
      body: o.json,
    });
    const text = JSON.stringify(res.body ?? null);
    return { status: res.status, body: res.body, headers: res.headers, text, json: () => res.body };
  }

  get(url: string, o?: CallOpts) { return this.request("GET", url, o); }
  post(url: string, o?: CallOpts) { return this.request("POST", url, o); }
  put(url: string, o?: CallOpts) { return this.request("PUT", url, o); }
  patch(url: string, o?: CallOpts) { return this.request("PATCH", url, o); }
  delete(url: string, o?: CallOpts) { return this.request("DELETE", url, o); }
}
