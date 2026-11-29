import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { diskCache } from "../src/disk-cache.ts";
import { _resetLastKnown, withLastKnown } from "../src/telemetry.ts";

const dirs: string[] = [];
afterEach(() => {
  diskCache.setDir(null);
  _resetLastKnown();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const live = (over: Record<string, unknown> = {}) => ({
  id: "acc1", nick: "Ite", level: 304, status: "online", state: "running", paused: false,
  automation: { autoHunt: true }, control: { mode: "browser" }, gold: 9_700_000, gems: 27,
  xpPerHour: 65_000_000, goldPerHour: 700_000, huntName: "Larvitar", map: { label: "Johto" },
  pokemon: { name: "Blastoise", level: 304 }, session: { startedAt: 1, items: {}, shinies: { seen: 0, captured: 0 } },
  ...over,
});
// Como o núcleo manda a conta logo ao abrir, antes do jogo responder.
const empty = () => live({ level: 0, status: "offline", state: "connecting", gold: 0, gems: 0, xpPerHour: 0, goldPerHour: 0, huntName: null, map: null, pokemon: null });

describe("últimos dados conhecidos da conta", () => {
  it("ao reabrir, mostra os dados salvos enquanto conecta e os ao vivo quando chegam", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "idle-last-"));
    dirs.push(dir);
    diskCache.setDir(dir);

    expect(withLastKnown(live())).toMatchObject({ gold: 9_700_000 }); // dado bom: passa direto e é salvo
    _resetLastKnown(); // fecha o app (memória some, disco fica)

    const opening = withLastKnown(empty());
    expect(opening).toMatchObject({
      stale: true, nick: "Ite", level: 304, gold: 9_700_000, gems: 27, huntName: "Larvitar",
      map: { label: "Johto" }, pokemon: { name: "Blastoise", level: 304 },
      status: "offline", state: "connecting", // estado é sempre o atual
      xpPerHour: 0, goldPerHour: 0, // taxas do momento não vêm do passado
    });
    expect(typeof opening.staleAt).toBe("number");

    const back = withLastKnown(live({ gold: 9_800_000 }));
    expect(back.stale).toBeUndefined();
    expect(back.gold).toBe(9_800_000);
  });

  it("sem nada salvo, devolve o que veio", () => {
    expect(withLastKnown(empty())).toEqual(empty());
  });
});
