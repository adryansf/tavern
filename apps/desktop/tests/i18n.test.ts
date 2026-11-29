import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const dirs: string[] = [];
afterEach(() => {
  vi.resetModules();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("idioma do processo principal", () => {
  it("usa o idioma do sistema sem escolha salva e salva a escolha da interface", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tavern-lang-"));
    dirs.push(dir);
    const file = join(dir, "ui-lang.json");
    const i18n = await import("../src/i18n.ts");
    expect(i18n.langFromLocale("pt-BR")).toBe("pt");
    expect(i18n.langFromLocale("es-419")).toBe("es");
    expect(i18n.langFromLocale("ja")).toBe("en");
    expect(i18n.initLang(file, "es-MX")).toBe("es");
    expect(i18n.tx({ pt: "Sair", en: "Quit", es: "Salir" })).toBe("Salir");

    const seen: string[] = [];
    i18n.onLangChange((l) => seen.push(l));
    i18n.setLang("en");
    i18n.setLang("xx");
    expect(seen).toEqual(["en"]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ lang: "en" });

    vi.resetModules();
    const again = await import("../src/i18n.ts");
    expect(again.initLang(file, "pt-BR")).toBe("en"); // escolha salva vale mais que o sistema
  });
});
