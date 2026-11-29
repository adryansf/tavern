/**
 * Identidade visual do Tavern — fonte única da geometria da marca.
 *
 * Direção "Refined Crest": T dourado de serifas abertas sobre um losango escuro com contorno de bronze.
 * Partiu do emblema/wordmark de referência do projeto e foi desenvolvida com o Gemini (via Antigravity CLI);
 * aqui fica a versão final, usada por gen-icons.mjs para gerar ícones, instaladores e os SVGs da interface.
 *
 * Coordenadas: o emblema vive num quadro de 512×512; o wordmark "TAVERN" ocupa x 322–1148, y 96–224.
 */

export const PALETTE = {
  goldHi: "#F8DC94",
  gold: "#CE9849",
  goldLo: "#9A6626",
  goldDeep: "#764B1B",
  bronze: "#8C622B",
  ink: "#161310",
  stone: "#1B1714",
  bgCenter: "#2A231C",
  bgMid: "#191511",
  bgEdge: "#0F0D0B",
  cream: "#FFF0C2",
};

/** Gradientes usados pelo emblema e pelo wordmark. `p` é o prefixo dos ids (cada SVG precisa de ids próprios). */
export function markDefs(p) {
  return `
    <linearGradient id="${p}stone" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="0%" stop-color="#27221D"/><stop offset="55%" stop-color="${PALETTE.stone}"/><stop offset="100%" stop-color="#12100E"/>
    </linearGradient>
    <linearGradient id="${p}bronze" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#D9AB60"/><stop offset="48%" stop-color="${PALETTE.bronze}"/><stop offset="100%" stop-color="#593A15"/>
    </linearGradient>
    <linearGradient id="${p}gold" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="0%" stop-color="${PALETTE.goldHi}"/><stop offset="46%" stop-color="${PALETTE.gold}"/><stop offset="84%" stop-color="${PALETTE.goldLo}"/><stop offset="100%" stop-color="${PALETTE.goldDeep}"/>
    </linearGradient>
    <linearGradient id="${p}edge" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFF5D4" stop-opacity=".9"/><stop offset="50%" stop-color="#E3B363" stop-opacity=".4"/><stop offset="100%" stop-color="#4A2B0A" stop-opacity=".3"/>
    </linearGradient>
    <linearGradient id="${p}wgold" x1="0" y1="98" x2="0" y2="222" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FAE09B"/><stop offset="46%" stop-color="${PALETTE.gold}"/><stop offset="84%" stop-color="${PALETTE.goldLo}"/><stop offset="100%" stop-color="#744A19"/>
    </linearGradient>
    <linearGradient id="${p}wedge" x1="0" y1="98" x2="0" y2="222" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFF6D6" stop-opacity=".72"/><stop offset="50%" stop-color="#E0AE5B" stop-opacity=".18"/><stop offset="100%" stop-color="#4A2B0A" stop-opacity=".35"/>
    </linearGradient>`;
}

const DIAMOND = "M256 36 L432 256 L256 476 L80 256 Z";
const T = "M76 96 H436 L420 174 L380 154 H296 V330 L320 354 L256 434 L192 354 L216 330 V154 H132 L92 174 Z";

/** Silhueta do emblema (para sombras desenhadas à parte, sem passar os gradientes por filtro). */
export const MARK_SILHOUETTE = `<path d="${DIAMOND}"/><path d="${T}"/>`;

/**
 * O emblema completo. `detail: false` tira os filetes finos (contorno interno, arestas de luz), que viram ruído
 * abaixo de ~48 px; o bisel em blocos fica, porque é ele que dá volume ao T.
 */
export function mark(p, { detail = true } = {}) {
  return `
    <path d="${DIAMOND}" fill="url(#${p}stone)" stroke="url(#${p}bronze)" stroke-width="${detail ? 11 : 16}" stroke-linejoin="miter"/>
    ${detail ? `<path d="M256 61 L412 256 L256 451 L100 256 Z" stroke="#B68542" stroke-opacity=".32" stroke-width="2.5" fill="none"/>` : ""}
    <path d="${T}" fill="${PALETTE.ink}" stroke="${PALETTE.ink}" stroke-width="12" stroke-linejoin="miter" stroke-miterlimit="3"/>
    <path d="${T}" fill="url(#${p}gold)"/>
    <path d="M76 96 H436 L420 110 H92 Z" fill="#FFF3CC" fill-opacity=".62"/>
    <path d="M76 96 L92 110 L102 154 L92 174 Z" fill="#FCE7AE" fill-opacity=".34"/>
    <path d="M216 154 L230 140 V335.5 L210 355.5 L192 354 L216 330 Z" fill="#FCE7AE" fill-opacity=".28"/>
    <path d="M436 96 L420 174 L410 154 L420 110 Z" fill="#4D2D0B" fill-opacity=".44"/>
    <path d="M92 174 L102 154 L130 140 H230 L216 154 H132 Z" fill="#52300C" fill-opacity=".42"/>
    <path d="M420 174 L380 154 H296 L282 140 H382 L410 154 Z" fill="#4A2A0A" fill-opacity=".48"/>
    <path d="M296 154 L282 140 V335.5 L302 355.5 L256 413 V434 L320 354 L296 330 Z" fill="#4A2A0A" fill-opacity=".46"/>
    <path d="M192 354 L210 355.5 L256 413 V434 Z" fill="#5C3610" fill-opacity=".28"/>
    ${detail ? `<path d="M92 110 H420 L410 154 L382 140 H282 V335.5 L302 355.5 L256 413 L210 355.5 L230 335.5 V140 H130 L102 154 Z" stroke="url(#${p}edge)" stroke-width="2.5" stroke-linejoin="miter" fill="none"/>` : ""}
    <path d="M256 107 L272 125 L256 143 L240 125 Z" fill="${PALETTE.ink}"/>
    ${detail ? `<path d="M240 125 L256 143 L272 125" stroke="${PALETTE.cream}" stroke-opacity=".48" stroke-width="2" fill="none"/>` : ""}`;
}

/** Letras de "TAVERN" (capitulares de serifas abertas, no mesmo desenho do T do emblema). */
const LETTERS = [
  "M322 98 H450 L444 126 L428 118 H399 V210 L411 222 H361 L373 210 V118 H344 L328 126 Z",
  "M508 96 L572 212 L582 222 H536 L544 212 L534 190 H482 L472 212 L480 222 H434 L444 212 Z M508 132 L490 172 H526 Z",
  "M552 98 H598 L590 108 L626 186 L662 108 L654 98 H700 L690 108 L626 224 L562 108 Z",
  "M720 98 H830 L824 124 L810 118 H758 V149 H804 L812 143 V175 L804 169 H758 V202 H814 L828 196 L834 222 H720 L732 210 V110 Z",
  "M860 98 H938 C966 98 980 112 980 133 C980 151 968 164 946 167 L978 212 L988 222 H948 L920 168 H898 V210 L910 222 H860 L872 210 V110 Z M898 118 V150 H936 C949 150 954 144 954 134 C954 124 949 118 936 118 Z",
  "M1012 98 H1050 L1112 182 V110 L1100 98 H1148 L1136 110 V222 H1110 L1048 138 V210 L1060 222 H1012 L1024 210 V110 Z",
];

/** Wordmark: contorno escuro por baixo + preenchimento dourado com aresta de luz. */
export function wordmark(p) {
  const paths = LETTERS.map((d) => `<path d="${d}"/>`).join("");
  return `
    <g fill="${PALETTE.ink}" stroke="${PALETTE.ink}" stroke-width="10" stroke-linejoin="round" fill-rule="evenodd">${paths}</g>
    <g fill="url(#${p}wgold)" stroke="url(#${p}wedge)" stroke-width="1.5" stroke-linejoin="miter" stroke-miterlimit="3" fill-rule="evenodd">${paths}</g>`;
}
export const WORDMARK_SILHOUETTE = `<g stroke="#000" stroke-width="10" stroke-linejoin="round" fill-rule="evenodd">${LETTERS.map((d) => `<path d="${d}"/>`).join("")}</g>`;

/**
 * Versão de uma cor só (bandeja do macOS como "template", ícones monocromáticos). Quadro 64×64.
 * Losango em dois tons de alfa e o T cheio.
 */
export const MONO = `
  <path d="M32 2 L58 32 L32 62 L6 32 Z" fill="#000" fill-opacity=".24"/>
  <path d="M32 2 L58 32 L32 62 L6 32 Z M32 7.5 L53 32 L32 56.5 L11 32 Z" fill="#000" fill-opacity=".38" fill-rule="evenodd"/>
  <path d="M8 14 H56 L53 26 L46 23 H38 V41 L41.5 44.5 L32 55.5 L22.5 44.5 L26 41 V23 H18 L11 26 Z" fill="#000"/>`;

// ------------------------------------------------------------------ SVGs prontos para a interface (navegador)
// Sombras com feDropShadow aqui são seguras: o navegador não tem o problema de degraus do resvg.

/** Emblema recortado ao conteúdo (com folga para a sombra). */
export function emblemSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 22 392 472" width="392" height="472" fill="none">
  <defs>${markDefs("em-")}
    <filter id="em-shadow" x="-16%" y="-14%" width="132%" height="136%"><feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#080706" flood-opacity=".6"/></filter>
  </defs>
  <g filter="url(#em-shadow)">${mark("em-")}</g>
</svg>`;
}

/** Só a palavra "TAVERN", recortada (para o menu lateral, ao lado do emblema). */
export function wordmarkSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="312 88 846 148" width="846" height="148" fill="none">
  <defs>${markDefs("wm-")}
    <filter id="wm-shadow" x="-4%" y="-12%" width="108%" height="136%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#080706" flood-opacity=".6"/></filter>
  </defs>
  <g filter="url(#wm-shadow)">${wordmark("wm-")}</g>
</svg>`;
}

/** Emblema + palavra lado a lado. */
export function lockupSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 320" width="1200" height="320" fill="none">
  <defs>${markDefs("lk-")}
    <filter id="lk-shadow" x="-16%" y="-14%" width="132%" height="136%"><feDropShadow dx="0" dy="9" stdDeviation="9" flood-color="#080706" flood-opacity=".65"/></filter>
    <filter id="lk-wshadow" x="-4%" y="-12%" width="108%" height="136%"><feDropShadow dx="0" dy="7" stdDeviation="6" flood-color="#080706" flood-opacity=".68"/></filter>
  </defs>
  <g transform="translate(14 16) scale(.5625)" filter="url(#lk-shadow)">${mark("lk-")}</g>
  <g filter="url(#lk-wshadow)">${wordmark("lk-")}</g>
</svg>`;
}
