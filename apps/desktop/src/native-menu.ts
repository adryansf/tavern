/**
 * Menus "⋯" da interface como menu nativo do sistema.
 *
 * As janelas do jogo (WebContentsView) ficam sempre acima do HTML da interface. Um menu em HTML obrigaria a escondê-las
 * (o jogo some e fica uma foto congelada no lugar). O menu nativo é desenhado pelo sistema por cima de tudo, então o jogo
 * continua visível e rodando enquanto o menu está aberto.
 */
import type { MenuItemConstructorOptions } from "electron";

export type NativeMenuItem =
  | { type: "separator" }
  | { type?: "normal" | "checkbox"; id: string; label: string; enabled?: boolean; checked?: boolean };

const MAX_ITEMS = 40;

/** Aceita só o formato esperado vindo do renderer (nada de roles, accelerators ou submenus arbitrários). */
export function sanitizeMenuItems(raw: unknown): NativeMenuItem[] {
  if (!Array.isArray(raw)) return [];
  const out: NativeMenuItem[] = [];
  for (const item of raw.slice(0, MAX_ITEMS)) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (r.type === "separator") {
      if (out.length > 0 && out.at(-1)!.type !== "separator") out.push({ type: "separator" });
      continue;
    }
    if (typeof r.id !== "string" || !r.id || r.id.length > 64) continue;
    if (typeof r.label !== "string" || !r.label.trim()) continue;
    const checkbox = r.type === "checkbox";
    out.push({
      type: checkbox ? "checkbox" : "normal",
      id: r.id,
      label: r.label.slice(0, 120),
      enabled: r.enabled !== false,
      ...(checkbox ? { checked: r.checked === true } : {}),
    });
  }
  while (out.length > 0 && out.at(-1)!.type === "separator") out.pop();
  return out;
}

export function menuTemplate(items: NativeMenuItem[], onPick: (id: string) => void): MenuItemConstructorOptions[] {
  return items.map((it) =>
    it.type === "separator"
      ? { type: "separator" }
      : {
          type: it.type === "checkbox" ? "checkbox" : "normal",
          label: it.label.replace(/&/g, "&&"), // "&" vira atalho de teclado no menu nativo
          enabled: it.enabled !== false,
          ...(it.type === "checkbox" ? { checked: Boolean(it.checked) } : {}),
          click: () => onPick(it.id),
        },
  );
}

/** Posição do menu em coordenadas da janela; inválida = onde está o mouse. */
export function sanitizePoint(raw: unknown): { x: number; y: number } | null {
  if (!raw || typeof raw !== "object") return null;
  const { x, y } = raw as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) };
}
