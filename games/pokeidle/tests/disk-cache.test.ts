import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiskCache, diskCache } from "../src/disk-cache.ts";
import { OutfitSprites } from "../src/sprite-outfit.ts";

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "idle-cache-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  diskCache.setDir(null);
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe("DiskCache", () => {
  it("grava e lê binário e JSON, respeitando a validade", () => {
    const c = new DiskCache(tmp());
    c.writeBuf("species/25.png", Buffer.from([1, 2, 3]));
    expect([...c.readBuf("species/25.png")!.data]).toEqual([1, 2, 3]);
    c.writeJson("outfits/7.json", { a: 1 });
    expect(c.readJson("outfits/7.json")!.data).toEqual({ a: 1 });
    const file = path.join(c.dir!, "outfits/7.json");
    const old = new Date(Date.now() - 3600_000);
    fs.utimesSync(file, old, old);
    expect(c.readJson("outfits/7.json", 60)).toBeNull(); // velho demais para o pedido
    expect(c.readJson("outfits/7.json")).not.toBeNull(); // mas ainda serve como "último bom"
  });

  it("recusa chaves que saem da pasta e fica desligado sem pasta", () => {
    const c = new DiskCache(tmp());
    c.writeBuf("../fora.txt", "x");
    c.writeBuf("/abs.txt", "x");
    expect(fs.existsSync(path.join(c.dir!, "..", "fora.txt"))).toBe(false);
    expect(c.readBuf("../fora.txt")).toBeNull();
    const off = new DiskCache(null);
    off.writeBuf("a.txt", "x");
    expect(off.readBuf("a.txt")).toBeNull();
  });
});

describe("OutfitSprites + cache em disco", () => {
  const sprite = { image: "https://pokeidle.io/p.png", pageW: 64, pageH: 64, x: 0, y: 0, w: 32, h: 32 };

  it("reaproveita o disco numa nova abertura e usa o último bom sem internet", async () => {
    diskCache.setDir(tmp());
    const first = new OutfitSprites();
    vi.spyOn(first, "_resolve").mockResolvedValue(sprite);
    expect(await first.get(1234)).toEqual(sprite);

    const reopened = new OutfitSprites(); // memória vazia, como ao abrir o app de novo
    const net = vi.spyOn(reopened, "_resolve").mockRejectedValue(new Error("offline"));
    expect(await reopened.get(1234)).toEqual(sprite);
    expect(net).not.toHaveBeenCalled(); // ainda dentro da validade: nem vai à rede

    const old = new Date(Date.now() - 8 * 24 * 3600_000); // venceu os 7 dias
    fs.utimesSync(path.join(diskCache.dir!, "outfits/1234.json"), old, old);
    const offline = new OutfitSprites();
    vi.spyOn(offline, "_resolve").mockRejectedValue(new Error("offline"));
    expect(await offline.get(1234)).toEqual(sprite); // sem internet: o último bom, mesmo velho
  });
});
