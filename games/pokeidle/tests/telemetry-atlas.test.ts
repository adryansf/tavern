/** Atlas de retratos: a imagem leva a versão (sem isso o cache do navegador embaralha os sprites). */
import { describe, expect, it } from "vitest";
import { atlasPayload, _fmtMult, _normalizeAutoColecao } from "../src/telemetry.ts";

describe("atlasPayload", () => {
  it("image gets version when missing", () => {
    const p = atlasPayload({ cols: 16, rows: 71, version: "abc", image: "/x/atlas.png", slots: { 1: [0, 0] } });
    expect(p.image.endsWith("/x/atlas.png?v=abc")).toBe(true);
    expect(p.version).toBe("abc");
  });

  it("image keeps version already there", () => {
    const p = atlasPayload({ version: "abc", image: "/x/atlas.png?v=abc" });
    expect(p.image.split("v=").length - 1).toBe(1);
  });

  it("old atlas without version still works", () => {
    const p = atlasPayload({ slots: {} });
    expect(p.image.endsWith("marker-atlas.png")).toBe(true);
    expect(p.version).toBe("");
  });
});

describe("_fmtMult", () => {
  it("formats the atlas label", () => {
    expect(_fmtMult(1)).toBeNull();
    expect(_fmtMult(2)).toBe("×2");
    expect(_fmtMult(1.5)).toBe("×1.5");
    expect(_fmtMult(1.25)).toBe("×1.25");
    expect(_fmtMult("x")).toBeNull();
  });
});

describe("_normalizeAutoColecao", () => {
  it("ignores boolean pot.min instead of turning true into 1", () => {
    const cfg = _normalizeAutoColecao({ autoColecao: { pot: { on: true, min: true } } });
    expect(cfg.pot.min).toBe(4);
    expect(_normalizeAutoColecao({ autoColecao: { pot: { on: true, min: 3 } } }).pot.min).toBe(3);
  });
});
