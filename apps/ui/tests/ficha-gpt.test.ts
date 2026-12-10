import { describe, expect, it } from "vitest";
import { fichaPokemonEmTexto, type FichaGptInput } from "../src/lib/fichaGpt.ts";

// Saída conferida contra o `fichaPokemonEmTexto` do próprio jogo (pokeidle.io/ficha-gpt.mjs, jogo 1.539.5).
const tyranitar: FichaGptInput = {
  lang: "pt",
  nome: "Tyranitar",
  especie: "Tyranitar",
  dex: 248,
  tipos: ["ROCK", "DARK"],
  shiny: false,
  lendario: false,
  nivel: 692,
  potencia: 3,
  qualidade: 1.599,
  qualidadePct: 99.2,
  ivs: { hp: 29, atk: 10, def: 27, spAtk: 27, spDef: 24, speed: 20 },
  bases: { hp: 100, atk: 134, def: 110, spAtk: 95, spDef: 100, speed: 61 },
  stats: { hp: 1879, atk: 1706, def: 1817, spAtk: 1651, spDef: 1640, speed: 1201 },
  nota: 3.668,
  faixa: "Razoável",
  poder: 2854,
  hpCombate: 22548,
  zmove: null,
  tmAoe: false,
};

describe("ficha Copiar p/ ChatGPT", () => {
  it("sai igual à do jogo", () => {
    expect(fichaPokemonEmTexto(tyranitar)).toBe(
      [
        "# Tyranitar — ficha do PokeIdle",
        "",
        "Ficha de um pokemon do PokeIdle, um MMO idle de pokemon. Os números são os do jogo, que tem regras próprias: use a regra de cálculo do fim desta ficha, e não a dos jogos oficiais.",
        "",
        "## O pokemon",
        "",
        "- Espécie: Tyranitar (#248) — ROCK / DARK",
        "- Shiny: não",
        "- Nível: 692",
        "- Potência: P3 (+10% em todos os stats)",
        "- Qualidade: 1.599 (melhor que 99% dos nascimentos)",
        "- IV somado: 137 de 192",
        "- Nota da Calculadora: 3.668 de 10 (Razoável)",
        "- Poder (⚔): 2,854",
        "- HP de combate: 22,548 (o HP do stat × 12)",
        "",
        "## Stats",
        "",
        "| Stat | Base da espécie | IV (1–32) | Stat atual (nível 692) |",
        "|---|---|---|---|",
        "| HP | 100 | 29 | 1,879 |",
        "| ATK | 134 | 10 | 1,706 |",
        "| DEF | 110 | 27 | 1,817 |",
        "| SP.ATK | 95 | 27 | 1,651 |",
        "| SP.DEF | 100 | 24 | 1,640 |",
        "| SPD | 61 | 20 | 1,201 |",
        "| Total | 600 | 137 | 9,894 |",
        "",
        "## TMs e Z-Move",
        "",
        "- Z-Move: nenhum (sem TM elemental)",
        "- TM AoE: não",
        "",
        "## Como o jogo calcula",
        "",
        "- Stat = (base + refino + 2 × IV) × (nível ÷ 100) × qualidade^expoente × potência × shiny × lendário",
        "- Expoente da qualidade: 0.95 no HP e no SPD; 0.8 no ATK, DEF, SP.ATK e SP.DEF",
        "- Potência: P1 ×1 · P2 ×1.05 · P3 ×1.1 · P4 ×1.25 · P5 ×2",
        "- Shiny: ×3 em todos os stats",
        "- Lendário ou Mítico: ×4 em todos os stats (vale pela espécie)",
        "- IV: de 1 a 32 em cada stat (6 a 192 somados) · Qualidade: de 0.8 a 1.8",
        '- O refino é o "+N" comprado com pedras: soma na base, antes do IV e de todo multiplicador.',
        "- A Nota da Calculadora vai de 0 a 10 DENTRO da espécie: 0 é o pior nascimento possível dela, 10 é P5 + shiny + IV máximo. Evoluir nunca baixa a nota. Lendário não tem nota.",
      ].join("\n"),
    );
  });

  it("escreve os números no formato do jogo (1,879) em qualquer idioma", () => {
    // Com "1.879" a calculadora de hunt do PokéIdle Guide lia 1,879 e indicava uma hunt fraca demais.
    for (const lang of ["pt", "en", "es"] as const) {
      const texto = fichaPokemonEmTexto({ ...tyranitar, lang });
      expect(texto).toContain("| HP | 100 | 29 | 1,879 |");
      expect(texto).toContain("| Total | 600 | 137 | 9,894 |");
      const tabela = texto.split("\n").filter((l) => l.startsWith("| "));
      for (const linha of tabela) expect(linha).not.toMatch(/\d\.\d{3}\b/);
    }
  });

  it("traz o Z-Move, o refino e o AoE como o jogo", () => {
    const texto = fichaPokemonEmTexto({
      ...tyranitar,
      refino: { hp: 3, def: 12 },
      zmove: { tipo: "rock", fisico: true },
      tmAoe: true,
    });
    expect(texto).toContain("| Stat | Base da espécie | Refino | IV (1–32) | Stat atual (nível 692) |");
    expect(texto).toContain("| DEF | 110 | +12 | 27 | 1,817 |");
    expect(texto).toContain("- Z-Move: Z-Move ROCK (o TM elemental de ROCK: golpe permanente, a mais dos golpes da espécie)");
    expect(texto).toContain("- Categoria: Físico — o dano usa o ATK deste pokemon (1,706) contra a DEF do alvo");
    expect(texto).toContain("- Cooldown: 60 s antes do desconto do Speed; neste pokemon, 58.86 s (Speed base 61 e IV de Speed 20: desconto de 1.91%)");
    expect(texto).toContain("e o Z-Move segue no 3×3 do alvo");
  });
});
