import { locale } from "./i18n";

// Formatadores no idioma atual (recriados só quando o idioma muda).
let fmtLocale = "";
let nf: Intl.NumberFormat;
let compact: Intl.NumberFormat;
function fmts() {
  const loc = locale();
  if (loc !== fmtLocale) {
    fmtLocale = loc;
    nf = new Intl.NumberFormat(loc);
    compact = new Intl.NumberFormat(loc, { notation: "compact", maximumFractionDigits: 1 });
  }
  return { nf, compact };
}

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export const fmtInt = (n: number) => fmts().nf.format(Math.round(n));
/** Número curto: 9.999 -> "9.999"; 15.800 -> "15.8K"; 1.5M; 3.6B; 2T (ponto decimal, sem ".0"). */
export function fmtShort(n: number): string {
  const abs = Math.abs(n);
  if (abs < 10_000) return fmtInt(n);
  const units = ["K", "M", "B", "T"];
  let i = 0;
  let v = abs;
  do {
    v /= 1000;
    i++;
  } while (Math.round(v * 10) / 10 >= 1000 && i < units.length);
  const s = (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  return `${n < 0 ? "-" : ""}${s}${units[i - 1]}`;
}
export const fmtCompact = (n: number) => (Math.abs(n) >= 10_000 ? fmts().compact.format(n) : fmtInt(n));
/** Decimal no idioma atual com casas fixas: fmtDec(1.35, 2) -> "1,35" (pt) / "1.35" (en). Use em vez de toFixed. */
export const fmtDec = (n: number, digits = 1) =>
  new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
/** Porcentagem no idioma atual a partir de 0–100: fmtPct(45.2) -> "45,2%" (pt). */
export const fmtPct = (n: number, digits = 1) =>
  `${new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(n)}%`;

export function fmtDuration(minutes: number) {
  const s = Math.max(0, Math.round(minutes * 60));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

/**
 * Converte o texto de um campo numérico em número; vazio → null. Aceita o jeito de cada idioma:
 * "1,5" e "1.5" (decimal), "12.000" (milhar em pt/es), "12,000.5" / "12.000,5" (o último separador é o decimal).
 */
export function parseNum(s: string, decimal = false): number | null {
  const t = s.trim();
  if (!t) return null;
  if (!decimal) {
    const n = Number(t.replace(/\D/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  const clean = t.replace(/[^\d.,-]/g, "");
  const lastDot = clean.lastIndexOf(".");
  const lastComma = clean.lastIndexOf(",");
  let dec: "." | "," | null;
  if (lastDot >= 0 && lastComma >= 0) dec = lastDot > lastComma ? "." : ",";
  else if (lastComma >= 0) dec = ",";
  else if (lastDot >= 0) dec = locale().startsWith("en") || !/^-?\d{1,3}(\.\d{3})+$/.test(clean) ? "." : null; // "12.000" em pt/es é milhar
  else dec = null;
  const thousands = dec === "." ? /,/g : /\./g;
  const normalized = (dec ? clean.replace(thousands, "").replace(dec, ".") : clean.replace(/[.,]/g, "")).replace(/(?!^)-/g, "");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}
