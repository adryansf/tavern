import { useSyncExternalStore } from "react";
import type { StrMsg } from "@/lib/i18n";

/**
 * Cores da interface escolhidas pela pessoa (Configurações → Aparência).
 * Tudo vira variáveis CSS em :root (canais "R G B", veja index.css), então Tailwind, estilos inline e SVG mudam juntos.
 * Fica salvo neste computador (localStorage) e é aplicado antes do primeiro desenho da tela (import em main.tsx).
 */
type RGB = [number, number, number];

export interface ThemeBase {
  id: string;
  label: StrMsg;
  void: RGB;
  surface: RGB;
  tile: RGB;
  raised: RGB;
  line: RGB;
  lineStrong: RGB;
  fg: RGB;
  mute: RGB;
}

export const BASES: ThemeBase[] = [
  // Padrão do Tavern: carvão quente, combinando com o dourado da marca.
  { id: "taverna", label: { pt: "Taverna", en: "Tavern", es: "Tavern" }, void: [17, 15, 13], surface: [26, 23, 20], tile: [34, 30, 26], raised: [43, 38, 33], line: [50, 44, 38], lineStrong: [72, 63, 53], fg: [240, 234, 224], mute: [166, 155, 140] },
  { id: "grafite", label: { pt: "Grafite", en: "Graphite", es: "Grafito" }, void: [17, 19, 26], surface: [24, 27, 37], tile: [31, 35, 48], raised: [38, 43, 58], line: [44, 49, 66], lineStrong: [58, 64, 87], fg: [233, 235, 243], mute: [143, 150, 173] },
  { id: "meia-noite", label: { pt: "Meia-noite", en: "Midnight", es: "Medianoche" }, void: [11, 17, 32], surface: [17, 26, 46], tile: [24, 35, 59], raised: [31, 44, 72], line: [38, 52, 82], lineStrong: [52, 69, 106], fg: [230, 236, 248], mute: [139, 152, 184] },
  { id: "carvao", label: { pt: "Carvão", en: "Charcoal", es: "Carbón" }, void: [18, 18, 18], surface: [26, 26, 26], tile: [34, 34, 34], raised: [42, 42, 42], line: [48, 48, 48], lineStrong: [64, 64, 64], fg: [236, 236, 236], mute: [150, 150, 150] },
  { id: "ameixa", label: { pt: "Ameixa", en: "Plum", es: "Ciruela" }, void: [21, 16, 25], surface: [29, 22, 35], tile: [38, 29, 46], raised: [47, 36, 57], line: [53, 41, 64], lineStrong: [70, 54, 86], fg: [240, 233, 245], mute: [160, 146, 172] },
];

export const ACCENTS: { hex: string; label: StrMsg }[] = [
  { hex: "#d9a95a", label: { pt: "Ouro", en: "Gold", es: "Oro" } },
  { hex: "#ff8fb1", label: { pt: "Chiclete", en: "Bubblegum", es: "Chicle" } },
  { hex: "#a99bff", label: { pt: "Lavanda", en: "Lavender", es: "Lavanda" } },
  { hex: "#6fc3ff", label: { pt: "Céu", en: "Sky", es: "Cielo" } },
  { hex: "#4fd8d0", label: { pt: "Turquesa", en: "Turquoise", es: "Turquesa" } },
  { hex: "#b9e769", label: { pt: "Lima", en: "Lime", es: "Lima" } },
  { hex: "#ffab7a", label: { pt: "Pêssego", en: "Peach", es: "Melocotón" } },
];

export interface Theme {
  base: string;
  accent: string;
}
export const DEFAULT_THEME: Theme = { base: "taverna", accent: "#d9a95a" };

const KEY = "tavern.theme";
const HEX = /^#[0-9a-f]{6}$/i;

const toRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as RGB;
const luminance = ([r, g, b]: RGB) => {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
};
/** Botões cheios usam texto escuro sobre o destaque: uma cor muito escura é clareada até o texto ficar legível. */
function legibleAccent(rgb: RGB): RGB {
  let c = rgb;
  for (let i = 0; i < 20 && luminance(c) < 0.3; i++) c = mix(c, [255, 255, 255], 0.1);
  return c;
}

function read(): Theme {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Theme> | null;
    return {
      base: BASES.some((b) => b.id === raw?.base) ? raw!.base! : DEFAULT_THEME.base,
      accent: typeof raw?.accent === "string" && HEX.test(raw.accent) ? raw.accent : DEFAULT_THEME.accent,
    };
  } catch {
    return DEFAULT_THEME;
  }
}

function apply(t: Theme) {
  const base = BASES.find((b) => b.id === t.base) ?? BASES[0];
  const accent = legibleAccent(toRgb(t.accent));
  const vars: Record<string, RGB> = {
    void: base.void,
    surface: base.surface,
    tile: base.tile,
    raised: base.raised,
    line: base.line,
    "line-strong": base.lineStrong,
    fg: base.fg,
    mute: base.mute,
    brand: accent,
    "brand-hi": mix(accent, [255, 255, 255], 0.25),
    "brand-deep": mix(accent, [0, 0, 0], 0.15),
  };
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) root.setProperty(`--${k}`, v.join(" "));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", `rgb(${base.void.join(",")})`);
}

let current = read();
apply(current);
const subs = new Set<() => void>();

export function setTheme(patch: Partial<Theme>) {
  current = { ...current, ...patch };
  if (!HEX.test(current.accent)) current.accent = DEFAULT_THEME.accent;
  apply(current);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* sem armazenamento: vale até fechar o app */
  }
  subs.forEach((f) => f());
}

export function resetTheme() {
  setTheme(DEFAULT_THEME);
}

export const useTheme = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => current,
  );

/** Cor de uma base em CSS, para as miniaturas do seletor. */
export const css = (rgb: RGB) => `rgb(${rgb.join(" ")})`;
