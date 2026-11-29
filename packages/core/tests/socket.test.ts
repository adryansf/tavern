import { getEventListeners } from "node:events";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { DirectSocket } from "../src/net/socket.ts";

describe("DirectSocket.connect", () => {
  it("doesn't leave abort listeners behind on the long-lived signal after failed attempts", async () => {
    // Porta que recusa a conexão: pega uma livre e fecha o servidor.
    const srv = createServer();
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
    const port = (srv.address() as AddressInfo).port;
    await new Promise<void>((r) => srv.close(() => r()));

    const signal = new AbortController().signal;
    for (let i = 0; i < 5; i++) {
      await expect(DirectSocket.connect(`ws://127.0.0.1:${port}`, { signal, openTimeout: 2 })).rejects.toBeTruthy();
    }
    expect(getEventListeners(signal, "abort")).toHaveLength(0);
  });

  it("rejects right away with an already-aborted signal", async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(DirectSocket.connect("ws://127.0.0.1:9", { signal: ac.signal })).rejects.toMatchObject({ name: "AbortError" });
  });
});
