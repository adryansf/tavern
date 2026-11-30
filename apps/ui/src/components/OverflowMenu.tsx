import { AnimatePresence, motion } from "framer-motion";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useHideDeckViews } from "@/lib/deckOverlay";
import type { NativeMenuItem } from "@/lib/transport";
import { msgs, useT } from "@/lib/i18n";
import { useEscape } from "@/lib/escape";

const m = msgs({
  mais: { pt: "Mais opções", en: "More options", es: "Más opciones" },
});

/**
 * Menu "⋯" com ações secundárias, cada uma com nome escrito.
 * No desktop abre o menu nativo do sistema: ele fica por cima das janelas do jogo (WebContentsView) sem escondê-las,
 * então o jogo continua aparecendo e rodando. Fora do desktop (navegador comum) usa um menu HTML num portal.
 */
export type MenuItem =
  | {
      kind?: "item";
      icon: LucideIcon;
      label: string;
      hint?: string;
      onSelect: () => void;
      disabled?: boolean;
      /** Estado ligado (ex.: som ativo, janela destacada): ícone em destaque. */
      active?: boolean;
      iconClass?: string;
    }
  | {
      kind: "custom";
      key: string;
      render: () => React.ReactNode;
      /** Como o item aparece no menu nativo do desktop, que não desenha HTML. */
      native?: MenuItem[];
    }
  | { kind: "separator"; key: string };

const WIDTH = 248;

export function OverflowMenu({
  items,
  label: labelProp,
  className = "",
  triggerClassName,
  align = "end",
  trigger,
}: {
  items: (MenuItem | false | null | undefined)[];
  label?: string;
  className?: string;
  triggerClassName?: string;
  align?: "start" | "end";
  /** Conteúdo do botão no lugar do "⋯" (ex.: ícone + rótulo, quando o menu é uma ação principal). */
  trigger?: React.ReactNode;
}) {
  const t = useT();
  const label = labelProp ?? t(m.mais);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useHideDeckViews(open && !window.tavern?.menu);
  useEscape(() => {
    setOpen(false);
    btn.current?.focus();
  }, open && !window.tavern?.menu); // o menu nativo não precisa esconder o jogo
  const list = items.filter(Boolean) as MenuItem[];
  const nativeMenu = typeof window !== "undefined" ? window.tavern?.menu : undefined;

  const openNative = async () => {
    if (!nativeMenu || !btn.current) return;
    const flat: MenuItem[] = list.flatMap((it) => (it.kind === "custom" ? (it.native ?? []) : [it]));
    const actions = new Map<string, () => void>();
    const payload: NativeMenuItem[] = flat.map((it, i) => {
      if (it.kind === "separator") return { type: "separator" };
      if (it.kind === "custom") return { type: "separator" }; // custom aninhado não tem forma nativa
      const id = `i${i}`;
      actions.set(id, it.onSelect);
      return { id, label: it.label, enabled: !it.disabled };
    });
    const r = btn.current.getBoundingClientRect();
    setOpen(true);
    try {
      const picked = await nativeMenu(payload, { x: r.left, y: r.bottom + 4 });
      if (picked) actions.get(picked)?.();
    } finally {
      setOpen(false);
    }
  };

  useLayoutEffect(() => {
    if (!open || nativeMenu || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      const h = menu.current?.offsetHeight ?? 0;
      const left = Math.max(8, Math.min(align === "end" ? r.right - WIDTH : r.left, window.innerWidth - WIDTH - 8));
      const up = r.bottom + 6 + h > window.innerHeight - 8 && r.top - 6 - h > 8;
      setPos({ left, top: up ? r.top - 6 - h : r.bottom + 6, up });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, align, nativeMenu]);

  useEffect(() => {
    if (!open || nativeMenu) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    menu.current?.querySelector<HTMLElement>("[role=menuitem]:not([disabled])")?.focus();
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [open, nativeMenu]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const els = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([disabled])") ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    els[(i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length]?.focus();
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (nativeMenu) void openNative();
          else setOpen((v) => !v);
        }}
        className={triggerClassName ?? `btn ${className}`}
        data-active={open || undefined}
      >
        {trigger ?? <MoreHorizontal className="size-4" aria-hidden />}
      </button>
      {createPortal(
        <AnimatePresence>
          {open && !nativeMenu && (
            <motion.div
              ref={menu}
              role="menu"
              aria-label={label}
              onKeyDown={onMenuKey}
              initial={{ opacity: 0, y: pos?.up ? 4 : -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: WIDTH }}
              className="dialog z-[60] p-1.5"
            >
              {list.map((it, i) => {
                if (it.kind === "separator") return <div key={it.key} className="my-1 h-px bg-line" role="separator" />;
                if (it.kind === "custom") return <div key={it.key}>{it.render()}</div>;
                const Icon = it.icon;
                return (
                  <button
                    key={`${it.label}-${i}`}
                    type="button"
                    role="menuitem"
                    disabled={it.disabled}
                    title={it.hint}
                    onClick={() => {
                      setOpen(false);
                      it.onSelect();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-fg outline-none transition-colors hover:bg-raised focus-visible:bg-raised disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Icon className={`size-4 shrink-0 ${it.active ? "text-brand" : (it.iconClass ?? "text-mute")}`} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{it.label}</span>
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
