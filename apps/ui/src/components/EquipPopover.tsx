import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ItemSprite } from "@/components/Sprites";
import { actions } from "@/lib/actions";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { useAccount } from "@/lib/telemetry";
import type { EquippedItem } from "@/lib/types";
import { msgs, useT } from "@/lib/i18n";
import { fmtInt } from "@/lib/utils";
import { useEscape } from "@/lib/escape";

const EASE = [0.22, 1, 0.36, 1] as const;
const W = 288;
const BEAST_BALL = 5; // não é vendida na loja: o bot não consegue repor

type Kind = "ball" | "potion" | "revive";
type NV = { kind: Kind; name: string };
const EQ_PT: Record<Kind, string> = { ball: "equipada", potion: "equipada", revive: "equipado" };
const EQ_ES: Record<Kind, string> = { ball: "equipada", potion: "equipada", revive: "equipado" };

const m = msgs({
  titulo: {
    pt: (v: { kind: Kind }) => (v.kind === "ball" ? "Bola" : v.kind === "revive" ? "Revive" : "Poção") + " " + EQ_PT[v.kind],
    en: (v: { kind: Kind }) => (v.kind === "ball" ? "Equipped ball" : v.kind === "revive" ? "Equipped revive" : "Equipped potion"),
    es: (v: { kind: Kind }) => (v.kind === "ball" ? "Ball" : v.kind === "revive" ? "Revivir" : "Poción") + " " + EQ_ES[v.kind],
  },
  trocar: {
    pt: (v: { kind: Kind }) => `Trocar ${v.kind === "ball" ? "bola" : v.kind === "revive" ? "revive" : "poção"} ${EQ_PT[v.kind]}`,
    en: (v: { kind: Kind }) => `Change equipped ${v.kind === "ball" ? "ball" : v.kind === "revive" ? "revive" : "potion"}`,
    es: (v: { kind: Kind }) => `Cambiar ${v.kind === "ball" ? "ball" : v.kind === "revive" ? "revivir" : "poción"} ${EQ_ES[v.kind]}`,
  },
  vaiComprar: {
    pt: (v: NV) => `${v.name} ${EQ_PT[v.kind]}. Sem estoque suficiente: o bot vai comprar.`,
    en: (v: NV) => `${v.name} equipped. Not enough in stock: the bot will buy more.`,
    es: (v: NV) => `${v.name} ${EQ_ES[v.kind]}. No hay suficiente en stock: el bot comprará más.`,
  },
  naoVendida: {
    pt: (v: NV) => `${v.name} ${EQ_PT[v.kind]}, mas não é vendida na loja e o estoque acabou.`,
    en: (v: NV) => `${v.name} equipped, but it isn't sold in the shop and you're out of stock.`,
    es: (v: NV) => `${v.name} ${EQ_ES[v.kind]}, pero no se vende en la tienda y se agotó el stock.`,
  },
  reposicaoOff: {
    pt: (v: NV) => `${v.name} ${EQ_PT[v.kind]}, mas a reposição automática desta conta está desligada.`,
    en: (v: NV) => `${v.name} equipped, but auto-restock is off for this account.`,
    es: (v: NV) => `${v.name} ${EQ_ES[v.kind]}, pero la reposición automática de esta cuenta está desactivada.`,
  },
  equipou: {
    pt: (v: NV) => `${v.name} ${EQ_PT[v.kind]}.`,
    en: (v: NV) => `${v.name} equipped.`,
    es: (v: NV) => `${v.name} ${EQ_ES[v.kind]}.`,
  },
  escolher: { pt: "Escolher", en: "Choose", es: "Elegir" },
  naoTrocou: { pt: "Não foi possível trocar.", en: "Couldn't change it.", es: "No se pudo cambiar." },
  semEstoque: { pt: "sem estoque", en: "out of stock", es: "sin stock" },
  semEstoqueCompra: { pt: "sem estoque · o bot compra", en: "out of stock · the bot buys more", es: "sin stock · el bot compra" },
  semEstoqueDesligada: { pt: "sem estoque · reposição desligada", en: "out of stock · restock off", es: "sin stock · reposición desactivada" },
  emEstoque: {
    pt: (v: { qty: string }) => <>em estoque: <span className="tnum">{v.qty}</span></>,
    en: (v: { qty: string }) => <>in stock: <span className="tnum">{v.qty}</span></>,
    es: (v: { qty: string }) => <>en stock: <span className="tnum">{v.qty}</span></>,
  },
});

/** Lista de poções, bolas ou revives para trocar o equipado. Abre ancorada no bloco clicado (fora do card, para não ser cortada). */
export function EquipPopover({
  kind,
  accId,
  options,
  selectedId,
  anchor,
  onClose,
  hideDeckViews = true,
}: {
  kind: Kind;
  accId: string;
  options: EquippedItem[];
  selectedId?: number;
  anchor: DOMRect;
  onClose: () => void;
  hideDeckViews?: boolean;
}) {
  useHideDeckViews(hideDeckViews);
  const [busy, setBusy] = useState<number | null>(null);
  const [note, setNote] = useState<{ tone: "ok" | "warn" | "err"; text: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const t = useT();
  const acc = useAccount(accId);
  const auto = acc?.automation;
  const gatePaused = Boolean(acc?.control?.paused);
  const restockOn =
    !gatePaused &&
    Boolean(kind === "potion" ? auto?.autoPotion : kind === "ball" ? auto?.autoBallRestock : auto?.autoReviveRestock);
  useEscape(onClose);

  useEffect(() => {
    const out = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    document.addEventListener("pointerdown", out);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("pointerdown", out);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  const height = options.length * 52 + 78;
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - W - 8));
  const below = anchor.bottom + 6 + height <= window.innerHeight;
  const top = below ? anchor.bottom + 6 : Math.max(8, anchor.top - 6 - height);

  const pick = async (o: EquippedItem) => {
    if (busy !== null) return;
    if (o.id === selectedId) return onClose();
    setBusy(o.id);
    setNote(null);
    try {
      const r = await actions.equip(accId, kind, o.id);
      const nv = { kind, name: o.name };
      if (r.willBuy) setNote({ tone: "ok", text: t(m.vaiComprar, nv) });
      else if (!r.buyable && r.stock === 0) setNote({ tone: "warn", text: t(m.naoVendida, nv) });
      else if (!r.restockEnabled && r.stock === 0) setNote({ tone: "warn", text: t(m.reposicaoOff, nv) });
      else setNote({ tone: "ok", text: t(m.equipou, nv) });
      setTimeout(onClose, 1400);
    } catch (e) {
      setNote({ tone: "err", text: e instanceof Error ? e.message : t(m.naoTrocou) });
    } finally {
      setBusy(null);
    }
  };

  return createPortal(
    <motion.div
      ref={ref}
      role="dialog"
      aria-label={t(m.trocar, { kind })}
      initial={{ opacity: 0, y: below ? -6 : 6, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
      transition={{ duration: 0.18, ease: EASE }}
      style={{ left, top, width: W, transformOrigin: below ? "top left" : "bottom left" }}
      className="dialog fixed z-[60] p-2"
    >
      <div className="px-2 pb-2 pt-1 text-sm font-semibold text-fg">{t(m.titulo, { kind })}</div>
      <ul className="space-y-0.5">
        {options.map((o) => {
          const on = o.id === selectedId;
          const empty = o.qty <= 0;
          return (
            <li key={o.id}>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void pick(o)}
                aria-pressed={on}
                className={`flex w-full items-center gap-2.5 rounded-well px-2 py-1.5 text-left transition-colors duration-150 disabled:opacity-60 ${
                  on ? "bg-brand/10" : "hover:bg-raised"
                }`}
              >
                <span className="flex size-8 shrink-0 items-center justify-center">
                  <ItemSprite icon={o.icon} size={30} alt="" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm font-medium leading-tight ${on ? "text-brand" : ""}`}>{o.name}</span>
                  <span className={`block text-xs ${empty ? "text-danger" : "text-mute"}`}>
                    {empty
                      ? kind === "ball" && o.id === BEAST_BALL
                        ? t(m.semEstoque)
                        : restockOn
                          ? t(m.semEstoqueCompra)
                          : t(m.semEstoqueDesligada)
                      : t(m.emEstoque, { qty: fmtInt(o.qty) })}
                  </span>
                </span>
                {busy === o.id ? <Loader2 className="size-4 shrink-0 animate-spin text-brand" aria-hidden /> : on ? <Check className="size-4 shrink-0 text-brand" aria-hidden /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      <AnimatePresence>
        {note && (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            role={note.tone === "err" ? "alert" : "status"}
            className={`mt-1.5 overflow-hidden px-1.5 text-xs ${note.tone === "err" ? "text-danger" : note.tone === "warn" ? "text-warning" : "text-success"}`}
          >
            {note.text}
          </motion.p>
        )}
      </AnimatePresence>
    </motion.div>,
    document.body,
  );
}

/**
 * Botão com foto, nome e estoque do item equipado (poção, bola ou revive) que abre o mesmo seletor do card da conta.
 * Usado onde a automação precisa dizer qual item é usado e reposto (ex.: Detalhes → Automação).
 */
export function EquipPicker({
  kind,
  accId,
  label,
  item,
  options,
}: {
  kind: Kind;
  accId: string;
  label: string;
  item?: EquippedItem | null;
  options?: EquippedItem[];
}) {
  const t = useT();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const can = !!options && options.length > 0;
  return (
    <>
      <button
        type="button"
        disabled={!can}
        aria-haspopup="dialog"
        aria-label={t(m.trocar, { kind })}
        title={t(m.trocar, { kind })}
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
        className="flex w-full min-w-0 items-center gap-2.5 rounded-well bg-surface px-2.5 py-2 text-left transition-colors enabled:hover:bg-raised enabled:active:scale-[.99] disabled:cursor-default"
      >
        <span className="flex size-9 shrink-0 items-center justify-center">
          <ItemSprite icon={item?.icon} size={32} alt="" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-mute">{label}</span>
          <span className="flex min-w-0 items-baseline gap-1.5 text-sm font-semibold">
            <span className="min-w-0 truncate">{item?.name ?? t(m.escolher)}</span>
            {item && <span className={`tnum shrink-0 text-xs font-medium ${item.qty > 0 ? "text-mute" : "text-danger"}`}>×{fmtInt(item.qty)}</span>}
          </span>
        </span>
        {can && <ChevronDown className="size-4 shrink-0 text-mute" aria-hidden />}
      </button>
      <AnimatePresence>
        {anchor && options && (
          <EquipPopover kind={kind} accId={accId} options={options} selectedId={item?.id} anchor={anchor} onClose={() => setAnchor(null)} />
        )}
      </AnimatePresence>
    </>
  );
}
