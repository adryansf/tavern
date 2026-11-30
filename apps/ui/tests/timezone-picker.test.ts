import { describe, expect, it } from "vitest";
import { buildZones, fmtOffset } from "../src/components/TimeZonePicker.tsx";

describe("lista de fusos", () => {
  it("mostra cidade, nome do fuso e diferença para UTC, em ordem de diferença", () => {
    const zones = buildZones("pt-BR");
    const sp = zones.find((z) => z.id === "America/Sao_Paulo")!;
    expect(sp.label).toMatch(/^São Paulo · Horário .*Brasília \(UTC−03:00\)$/);
    expect(zones.find((z) => z.id === "UTC")).toBeTruthy();
    const offsets = zones.map((z) => z.offsetMin);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(zones.length).toBeGreaterThan(300);
  });

  it("acha o fuso pela busca sem acento, pelo nome do fuso ou pela diferença", () => {
    const zones = buildZones("pt-BR");
    const find = (q: string) => zones.filter((z) => z.search.includes(q)).map((z) => z.id);
    expect(find("sao paulo")).toContain("America/Sao_Paulo");
    expect(find("brasilia")).toContain("America/Sao_Paulo");
    expect(find("lisbon")).toContain("Europe/Lisbon");
    expect(find("lisboa")).toContain("Europe/Lisbon");
    expect(find("toquio")).toContain("Asia/Tokyo");
  });

  it("formata a diferença com sinal e minutos", () => {
    expect([fmtOffset(-180), fmtOffset(0), fmtOffset(330)]).toEqual(["UTC−03:00", "UTC+00:00", "UTC+05:30"]);
  });
});
