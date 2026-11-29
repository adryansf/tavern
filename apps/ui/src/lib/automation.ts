import type { AccountAutomation } from "./types";
import { msgs, tr, type StrMsg } from "./i18n";

const m = msgs({
  xp: { pt: "XP/h (Pokémon)", en: "XP/h (Pokémon)", es: "XP/h (Pokémon)" },
  xpCurto: { pt: "XP", en: "XP", es: "XP" },
  xpTreinador: { pt: "XP/h (Treinador)", en: "XP/h (Trainer)", es: "XP/h (Entrenador)" },
  xpTreinadorCurto: { pt: "XP Trein.", en: "Trainer XP", es: "XP Entren." },
  ouro: { pt: "Ouro/h", en: "Gold/h", es: "Oro/h" },
  ouroCurto: { pt: "Ouro", en: "Gold", es: "Oro" },
  shiny: { pt: "Shiny/h", en: "Shiny/h", es: "Shiny/h" },
  shinyCurto: { pt: "Shiny", en: "Shiny", es: "Shiny" },
  fragmento: { pt: "Fragmento/h", en: "Fragment/h", es: "Fragmento/h" },
  fragmentoCurto: { pt: "Frag.", en: "Frag.", es: "Frag." },
  todasRegioes: { pt: "Todas as regiões", en: "All regions", es: "Todas las regiones" },
  auto: { pt: "Auto · {p}{r}", en: "Auto · {p}{r}", es: "Auto · {p}{r}" },
  fixa: { pt: "Fixa · {nome}", en: "Fixed · {nome}", es: "Fija · {nome}" },
  manual: { pt: "Manual", en: "Manual", es: "Manual" },
  gameAutoPotion: { pt: "Cura automática", en: "Auto heal", es: "Curación automática" },
  gameAutoRevive: { pt: "Revive ao desmaiar", en: "Revive on faint", es: "Revive al desmayarse" },
  autoPotionFallback: { pt: "Fallback de poção", en: "Potion fallback", es: "Poción de respaldo" },
  autoCenter: { pt: "Auto-Centro", en: "Auto-Center", es: "Auto-Centro" },
  autoPotion: { pt: "Repor poções", en: "Restock potions", es: "Reponer pociones" },
  autoBallRestock: { pt: "Repor Pokébolas", en: "Restock Poké Balls", es: "Reponer Poké Balls" },
  autoReviveRestock: { pt: "Repor Revives", en: "Restock Revives", es: "Reponer Revives" },
  autoCatch: { pt: "Captura", en: "Catch", es: "Captura" },
  autoPassClaim: { pt: "Passe", en: "Pass", es: "Pase" },
  pvpAuto: { pt: "PVP", en: "PvP", es: "PvP" },
  autoVoltarHunt: { pt: "Voltar à hunt", en: "Back to hunt", es: "Volver a la hunt" },
});

/** Modo de hunt da conta. Manual = fica onde está; Fixa = sempre a mesma hunt; Automática = melhor hunt do simulador. */
export type HuntMode = "manual" | "fixa" | "auto";

export const huntModeOf = (a?: AccountAutomation | null): HuntMode =>
  a?.autoBestHunt ? "auto" : a?.huntSlug ? "fixa" : "manual";

// Rótulos são mensagens (pt/en/es): quem mostra resolve com t()/tr() na hora.
const same = (s: string): StrMsg => ({ pt: s, en: s, es: s });

export const HUNT_PRIORITIES: { id: string; label: StrMsg; short: StrMsg }[] = [
  { id: "xp", label: m.xp, short: m.xpCurto },
  { id: "xpTreinador", label: m.xpTreinador, short: m.xpTreinadorCurto },
  { id: "ouro", label: m.ouro, short: m.ouroCurto },
  { id: "shiny", label: m.shiny, short: m.shinyCurto },
  { id: "fragmento", label: m.fragmento, short: m.fragmentoCurto },
];

export const HUNT_REGIONS: { id: string; label: StrMsg }[] = [
  { id: "all", label: m.todasRegioes },
  { id: "kanto", label: same("Kanto") },
  { id: "outland", label: same("Outland") },
  { id: "johto", label: same("Johto") },
  { id: "hoenn", label: same("Hoenn") },
  { id: "sinnoh", label: same("Sinnoh") },
  { id: "unova", label: same("Unova") },
  { id: "kalos", label: same("Kalos") },
  { id: "alola", label: same("Alola") },
  { id: "galar", label: same("Galar") },
  { id: "paldea", label: same("Paldea") },
  { id: "orre", label: same("Orre") },
];

export const prettySlug = (s?: string | null) =>
  s ? s.replace(/[_-]+/g, " ").replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase()) : "—";

/** "Auto · XP · Johto" / "Fixa · Onix Cave" / "Manual" (rótulo curto para o card). */
export function huntModeLabel(a: AccountAutomation | null | undefined, fixedName?: string | null): string {
  const mode = huntModeOf(a);
  if (mode === "auto") {
    const pm = HUNT_PRIORITIES.find((x) => x.id === (a?.autoBestHuntPriority || "xp"))?.short;
    const p = pm ? tr(pm) : "XP";
    const rm = a?.autoBestHuntRegion && a.autoBestHuntRegion !== "all" ? HUNT_REGIONS.find((x) => x.id === a.autoBestHuntRegion)?.label : undefined;
    const r = a?.autoBestHuntRegion && a.autoBestHuntRegion !== "all" ? (rm ? tr(rm) : a.autoBestHuntRegion) : "";
    return tr(m.auto, { p, r: r ? ` · ${r}` : "" });
  }
  if (mode === "fixa") return tr(m.fixa, { nome: fixedName || prettySlug(a?.huntSlug) });
  return tr(m.manual);
}

/** As automações liga/desliga mostradas no resumo do card (o modo de hunt fica à parte). */
export const AUTOMATION_FLAGS: { key: keyof AccountAutomation; label: StrMsg }[] = [
  { key: "gameAutoPotion", label: m.gameAutoPotion },
  { key: "gameAutoRevive", label: m.gameAutoRevive },
  { key: "autoPotionFallback", label: m.autoPotionFallback },
  { key: "autoCenter", label: m.autoCenter },
  { key: "autoPotion", label: m.autoPotion },
  { key: "autoBallRestock", label: m.autoBallRestock },
  { key: "autoReviveRestock", label: m.autoReviveRestock },
  { key: "autoCatch", label: m.autoCatch },
  { key: "autoPassClaim", label: m.autoPassClaim },
  { key: "pvpAuto", label: m.pvpAuto },
  { key: "autoVoltarHunt", label: m.autoVoltarHunt },
];

export function automationCount(a?: AccountAutomation | null) {
  if (!a) return { on: 0, total: AUTOMATION_FLAGS.length };
  return { on: AUTOMATION_FLAGS.filter((f) => Boolean(a[f.key])).length, total: AUTOMATION_FLAGS.length };
}
