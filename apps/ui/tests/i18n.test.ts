import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

/** Carrega lib/lang + lib/i18n com um "navegador" falso (idiomas do sistema e localStorage). */
async function load(languages: string[], saved?: string) {
  const store = new Map<string, string>(saved ? [["tavern.lang", saved]] : []);
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  vi.stubGlobal("navigator", { languages, language: languages[0] });
  const setLangDesktop = vi.fn();
  vi.stubGlobal("window", { tavern: { setLang: setLangDesktop } });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  const lang = await import("../src/lib/lang.ts");
  const i18n = await import("../src/lib/i18n.ts");
  const utils = await import("../src/lib/utils.ts");
  return { lang, i18n, utils, store, setLangDesktop };
}

describe("idioma do app", () => {
  it("segue o idioma do sistema na primeira abertura", async () => {
    expect((await load(["pt-BR", "en"])).lang.getLang()).toBe("pt");
    vi.resetModules();
    expect((await load(["es-AR"])).lang.getLang()).toBe("es");
    vi.resetModules();
    expect((await load(["de-DE", "fr"])).lang.getLang()).toBe("en"); // nenhum dos três: inglês
    vi.resetModules();
    expect((await load(["de-DE", "es"])).lang.getLang()).toBe("es"); // segunda preferência
  });

  it("a escolha salva vale mais que o sistema, e trocar avisa o desktop e o <html lang>", async () => {
    const { lang, store, setLangDesktop } = await load(["pt-BR"], "es");
    expect(lang.getLang()).toBe("es");
    expect(setLangDesktop).toHaveBeenLastCalledWith("es");
    expect(document.documentElement.lang).toBe("es");
    lang.setLang("en");
    expect(store.get("tavern.lang")).toBe("en");
    expect(setLangDesktop).toHaveBeenLastCalledWith("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("traduz mensagens com variáveis e plural, e formata números no idioma atual", async () => {
    const { lang, i18n, utils } = await load(["pt-BR"]);
    const m = i18n.msgs({
      ola: { pt: "Olá, {nome}!", en: "Hi, {nome}!", es: "¡Hola, {nome}!" },
      contas: {
        pt: (v: { n: number }) => (v.n === 1 ? "1 conta" : `${v.n} contas`),
        en: (v: { n: number }) => (v.n === 1 ? "1 account" : `${v.n} accounts`),
        es: (v: { n: number }) => (v.n === 1 ? "1 cuenta" : `${v.n} cuentas`),
      },
    });
    expect(i18n.tr(m.ola, { nome: "Ash" })).toBe("Olá, Ash!");
    expect(utils.fmtInt(1234567)).toBe("1.234.567");
    expect(i18n.locale()).toBe("pt-BR");
    lang.setLang("en");
    expect(i18n.tr(m.contas, { n: 2 })).toBe("2 accounts");
    expect(utils.fmtInt(1234567)).toBe("1,234,567");
    lang.setLang("es");
    expect(i18n.tr(m.ola, { nome: "Misty" })).toBe("¡Hola, Misty!");
    expect(i18n.locale()).toBe("es-ES");
  });
});

describe("campos numéricos do mercado", () => {
  it("leem decimais e milhares do jeito de cada idioma", async () => {
    const { lang } = await load(["pt-BR"]);
    const { parseNum } = await import("../src/lib/utils.ts");
    const cases: Array<[string, boolean, number | null]> = [
      ["1,20", true, 1.2], ["1.20", true, 1.2], ["12.000", true, 12000], ["12.000,5", true, 12000.5],
      ["5,432", true, 5.432], ["12.000", false, 12000], ["", true, null],
    ];
    for (const [s, dec, want] of cases) expect([s, parseNum(s, dec)]).toEqual([s, want]);
    lang.setLang("en");
    expect(parseNum("1.20", true)).toBe(1.2);
    expect(parseNum("12,000.5", true)).toBe(12000.5);
    expect(parseNum("12.000", true)).toBe(12); // em inglês o ponto é sempre decimal
    expect(parseNum("1,20", true)).toBe(1.2);
  });
});
