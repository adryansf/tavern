import { afterEach, describe, expect, it } from "vitest";
import { getLang, isLang, locale, msgs, onLangChange, setLang, tx } from "../src/i18n.ts";

afterEach(() => setLang("pt"));

const m = msgs({
  semConta: { pt: "Conta não encontrada.", en: "Account not found.", es: "Cuenta no encontrada." },
  vendeu: { pt: "{nick} vendeu {qtd}×", en: "{nick} sold {qtd}×", es: "{nick} vendió {qtd}×" },
  contas: {
    pt: (v: { n: number }) => (v.n === 1 ? "1 conta" : `${v.n} contas`),
    en: (v: { n: number }) => (v.n === 1 ? "1 account" : `${v.n} accounts`),
    es: (v: { n: number }) => (v.n === 1 ? "1 cuenta" : `${v.n} cuentas`),
  },
});

describe("i18n do núcleo", () => {
  it("começa em português e traduz conforme o idioma do app", () => {
    expect(getLang()).toBe("pt");
    expect(tx(m.semConta)).toBe("Conta não encontrada.");
    setLang("en");
    expect(tx(m.semConta)).toBe("Account not found.");
    expect(tx(m.vendeu, { nick: "Ash", qtd: 3 })).toBe("Ash sold 3×");
    expect(tx(m.contas, { n: 1 })).toBe("1 account");
    expect(locale()).toBe("en-US");
    setLang("es");
    expect(tx(m.contas, { n: 2 })).toBe("2 cuentas");
    expect(tx(m.semConta, undefined, "pt")).toBe("Conta não encontrada."); // idioma pedido explicitamente
  });

  it("ignora idioma inválido, avisa trocas e deixa variáveis ausentes visíveis", () => {
    const seen: string[] = [];
    const off = onLangChange((l) => seen.push(l));
    setLang("fr" as never);
    setLang("es");
    setLang("es");
    off();
    setLang("en");
    expect(seen).toEqual(["es"]);
    expect(isLang("pt") && !isLang("PT") && !isLang(1)).toBe(true);
    expect(tx(m.vendeu, { nick: "Misty" })).toBe("Misty sold {qtd}×");
  });
});
