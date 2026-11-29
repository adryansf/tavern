import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { httpRequest } from "../src/net/http.ts";

const servers: http.Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

async function serve(handler: http.RequestListener): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("httpRequest", () => {
  it("caps the response size", async () => {
    const url = await serve((_req, res) => {
      res.write(Buffer.alloc(64 * 1024));
      res.end(Buffer.alloc(64 * 1024));
    });
    await expect(httpRequest(url, { maxBytes: 100 * 1024 })).rejects.toThrow(/larger than/);
    expect((await httpRequest(url, { maxBytes: 200 * 1024 })).body.length).toBe(128 * 1024);
  });

  it("drops credentials when a redirect leaves the origin, keeps them on the same origin", async () => {
    const seen: Array<string | undefined> = [];
    const other = await serve((req, res) => {
      seen.push(req.headers.authorization);
      res.end("ok");
    });
    const origin = await serve((req, res) => {
      if (req.url === "/same") {
        res.writeHead(302, { location: "/final" }).end();
      } else if (req.url === "/final") {
        seen.push(req.headers.authorization);
        res.end("ok");
      } else {
        res.writeHead(302, { location: `${other}/x` }).end();
      }
    });
    await httpRequest(`${origin}/same`, { headers: { Authorization: "Bearer s3cret" } });
    await httpRequest(`${origin}/away`, { headers: { Authorization: "Bearer s3cret" } });
    expect(seen).toEqual(["Bearer s3cret", undefined]);
  });

  it("refuses redirects to other schemes", async () => {
    const url = await serve((_req, res) => res.writeHead(302, { location: "file:///etc/passwd" }).end());
    await expect(httpRequest(url)).rejects.toThrow(/unsupported scheme/);
  });
});
