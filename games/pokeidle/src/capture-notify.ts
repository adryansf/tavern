/**
 * Campos da notificação de captura (Discord/Telegram/Central) a partir do evento `capturado` do jogo.
 *
 * O evento da bola (`bola`, sucesso) só diz nome e nível; logo depois o servidor manda `capturado` com o Pokémon
 * inteiro (o mesmo formato de `estado.pokemons`): nota, IVs, qualidade, potência, poder, tipos e para onde foi
 * (equipe, Depot ou vendido pela venda automática). É dele que sai a notificação completa.
 */
import { fmtThousands, isDict, locale, msgs, pyFloat, pyInt, tx, type Dict } from "@tavern/core";
import { faixaDaNota, IV_MAX } from "./pokemon-calc.ts";

const m = msgs({
  nivel: { pt: "Nível", en: "Level", es: "Nivel" },
  nivelSelvagem: { pt: "{n} (selvagem Nv. {de})", en: "{n} (wild Lv. {de})", es: "{n} (salvaje Nv. {de})" },
  nota: { pt: "Nota", en: "Grade", es: "Nota" },
  iv: { pt: "IV total", en: "Total IV", es: "IV total" },
  ivs: { pt: "IVs", en: "IVs", es: "IVs" },
  qualidade: { pt: "Qualidade", en: "Quality", es: "Calidad" },
  potencia: { pt: "Potência", en: "Potency", es: "Potencia" },
  poder: { pt: "Poder", en: "Power", es: "Poder" },
  tipos: { pt: "Tipos", en: "Types", es: "Tipos" },
  destino: { pt: "Destino", en: "Sent to", es: "Destino" },
  equipe: { pt: "Equipe", en: "Team", es: "Equipo" },
  depot: { pt: "Depot", en: "Depot", es: "Depot" },
  vendido: { pt: "Vendido automaticamente (+{gold} gold)", en: "Auto-sold (+{gold} gold)", es: "Vendido automáticamente (+{gold} oro)" },
});

const FAIXA_NOME: Record<string, { pt: string; en: string; es: string }> = {
  "extremamente-fraco": { pt: "extremamente fraco", en: "extremely weak", es: "extremadamente débil" },
  fraco: { pt: "fraco", en: "weak", es: "débil" },
  mediano: { pt: "mediano", en: "average", es: "mediano" },
  razoavel: { pt: "razoável", en: "fair", es: "razonable" },
  bom: { pt: "bom", en: "good", es: "bueno" },
  forte: { pt: "forte", en: "strong", es: "fuerte" },
  poderoso: { pt: "poderoso", en: "powerful", es: "poderoso" },
  mitico: { pt: "mítico", en: "mythic", es: "mítico" },
  legendario: { pt: "legendário", en: "legendary", es: "legendario" },
  divino: { pt: "divino", en: "divine", es: "divino" },
};

const IV_ABREV: Record<string, string> = { hp: "HP", atk: "Atk", def: "Def", spAtk: "SpA", spDef: "SpD", speed: "Spe" };

const lang = (): "pt" | "en" | "es" => {
  const l = locale().slice(0, 2);
  return l === "en" || l === "es" ? l : "pt";
};

const num = (v: number, digits: number): string =>
  new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);

const has = (v: unknown): boolean => v !== null && v !== undefined && v !== "";

/** Campos (nome, valor, inline) com os dados do Pokémon capturado; o que o servidor não mandar fica de fora. */
export function captureFields(p: Dict, ev: Dict = {}): Array<[string, string, boolean]> {
  const out: Array<[string, string, boolean]> = [];
  if (has(p.level)) {
    const lv = fmtThousands(pyInt(p.level));
    out.push([tx(m.nivel), has(ev.levelSelvagem) ? tx(m.nivelSelvagem, { n: lv, de: fmtThousands(pyInt(ev.levelSelvagem)) }) : lv, true]);
  }
  if (has(p.nota)) {
    const nota = pyFloat(p.nota);
    const faixa = FAIXA_NOME[faixaDaNota(nota)]?.[lang()];
    out.push([tx(m.nota), `**${num(nota, 2)}** / 10${faixa ? ` · ${faixa}` : ""}`, true]);
  }
  const ivs = isDict(p.ivs) ? p.ivs : null;
  if (ivs) {
    const total = Object.values(ivs).reduce((a: number, x) => a + (typeof x === "number" ? x : 0), 0);
    out.push([tx(m.iv), `${total} / ${IV_MAX}`, true]);
  }
  if (has(p.quality)) out.push([tx(m.qualidade), num(pyFloat(p.quality), 2), true]);
  if (has(p.potencia)) out.push([tx(m.potencia), `${pyInt(p.potencia)} / 5`, true]);
  if (has(p.poder)) out.push([tx(m.poder), fmtThousands(pyInt(p.poder)), true]);
  if (Array.isArray(p.tipos) && p.tipos.length > 0) out.push([tx(m.tipos), p.tipos.join(" / "), true]);
  if (ivs) {
    const parts = Object.entries(IV_ABREV)
      .filter(([k]) => typeof ivs[k] === "number")
      .map(([k, label]) => `${label} ${ivs[k]}`);
    if (parts.length > 0) out.push([tx(m.ivs), parts.join(" · "), false]);
  }
  if (has(ev.vendidoAuto)) out.push([tx(m.destino), tx(m.vendido, { gold: fmtThousands(pyInt(ev.vendidoAuto)) }), true]);
  else if (ev.paraDepot !== undefined) out.push([tx(m.destino), ev.paraDepot ? tx(m.depot) : tx(m.equipe), true]);
  return out;
}

/** Retrato público da espécie (PokeAPI) para a miniatura do Discord; só para Pokédex 1–1025. */
export function captureThumb(p: Dict): string | null {
  const dex = pyInt(p.speciesId ?? p.pokeId ?? 0);
  if (!(dex >= 1 && dex <= 1025)) return null;
  const base = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
  return p.shiny ? `${base}/shiny/${dex}.png` : `${base}/${dex}.png`;
}
