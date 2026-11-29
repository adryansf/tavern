import { describe, expect, it, vi } from "vitest";
import { menuTemplate, sanitizeMenuItems, sanitizePoint } from "../src/native-menu.ts";

describe("menu nativo dos ⋯", () => {
  it("aceita só itens válidos e limpa separadores sobrando", () => {
    const items = sanitizeMenuItems([
      { type: "separator" },
      { id: "a", label: "Recarregar o jogo" },
      { id: "", label: "sem id" },
      { id: "b", label: "   " },
      { id: "c", label: "Silenciar", enabled: false, role: "quit", accelerator: "Ctrl+Q", submenu: [] },
      { type: "separator" },
      { type: "separator" },
      { id: "d", label: "Painel", type: "checkbox", checked: true },
      { type: "separator" },
      "lixo",
      null,
    ]);
    expect(items).toEqual([
      { type: "normal", id: "a", label: "Recarregar o jogo", enabled: true },
      { type: "normal", id: "c", label: "Silenciar", enabled: false },
      { type: "separator" },
      { type: "checkbox", id: "d", label: "Painel", enabled: true, checked: true },
    ]);
    expect(sanitizeMenuItems("nada")).toEqual([]);
    expect(sanitizeMenuItems(Array.from({ length: 100 }, (_, i) => ({ id: `x${i}`, label: "x" })))).toHaveLength(40);
  });

  it("monta o template e devolve o id clicado", () => {
    const onPick = vi.fn();
    const tpl = menuTemplate(
      [
        { type: "normal", id: "a", label: "Som & música" },
        { type: "separator" },
        { type: "checkbox", id: "b", label: "Painel", checked: true },
      ],
      onPick,
    );
    expect(tpl[0]).toMatchObject({ type: "normal", label: "Som && música", enabled: true });
    expect(tpl[1]).toEqual({ type: "separator" });
    expect(tpl[2]).toMatchObject({ type: "checkbox", checked: true });
    (tpl[2]!.click as () => void)();
    expect(onPick).toHaveBeenCalledWith("b");
  });

  it("valida a posição", () => {
    expect(sanitizePoint({ x: 10.6, y: -3 })).toEqual({ x: 11, y: 0 });
    expect(sanitizePoint({ x: Number.NaN, y: 1 })).toBeNull();
    expect(sanitizePoint(null)).toBeNull();
  });
});
