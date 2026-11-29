import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "framer-motion";
import { useEffect } from "react";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { fmtShort } from "@/lib/utils";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  confirmar: { pt: "Confirmar", en: "Confirm", es: "Confirmar" },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  enviando: { pt: "Enviando…", en: "Sending…", es: "Enviando…" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
});

const EASE = [0.22, 1, 0.36, 1] as const;

/** Número que "rola" até o novo valor (ease-out exponencial), sem re-render do React por frame. */
export function AnimatedNumber({ value, format = fmtShort }: { value: number; format?: (n: number) => string }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => format(Math.round(v)));
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.8, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, mv]);
  return <motion.span className="tnum">{text}</motion.span>;
}

/**
 * Diálogo de confirmação para ações irreversíveis (ex.: vender o Depot).
 * Fecha com Esc, clique no fundo, ou os botões; `busy` desativa os botões
 * e troca o texto de confirmação por um aviso de execução em andamento.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  busy = false,
  busyLabel,
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  busyLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  useHideDeckViews(open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          transition={{ duration: 0.2 }}
          onClick={() => !busy && onCancel()}
          role="presentation"
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.15 } }}
            transition={{ duration: 0.25, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
            className="dialog w-full max-w-sm p-4 sm:p-5"
          >
            <h2 id="confirm-title" className="text-lg font-bold leading-tight sm:text-xl">
              {title}
            </h2>
            <div className="mt-2 text-sm leading-relaxed text-mute sm:text-base">{message}</div>
            <div className="mt-4 flex justify-end gap-2 sm:mt-5">
              <button className="btn" onClick={onCancel} disabled={busy}>
                {cancelLabel ?? t(m.cancelar)}
              </button>
              <button
                className={`btn border-0 font-bold text-void ${danger ? "bg-danger hover:bg-danger/85" : "bg-brand hover:bg-brand-hi"}`}
                onClick={onConfirm}
                disabled={busy}
              >
                {busy ? (busyLabel ?? t(m.enviando)) : (confirmLabel ?? t(m.confirmar))}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Ícones de moeda do próprio jogo (pixel art). */
const SITE = "https://pokeidle.io";
export function Coin({ kind, size = 28 }: { kind: "gold" | "gem"; size?: number }) {
  const t = useT();
  return (
    <img
      src={`${SITE}/midia/${kind === "gold" ? "moeda-ouro" : "moeda-gema"}.png`}
      alt={kind === "gold" ? t(m.gold) : t(m.gemas)}
      width={size}
      height={size}
      style={{ width: size, height: size, maxWidth: "100%", maxHeight: "100%", imageRendering: "pixelated", objectFit: "contain" }}
    />
  );
}

/** Moeda de ouro com seta verde: ganho de ouro por hora. */
export function GoldPerHourIcon({ size }: { size?: number }) {
  return (
    <span className="relative flex size-full items-center justify-center">
      <Coin kind="gold" size={size} />
      <span className="absolute -right-0.5 -top-1 rounded-full bg-success px-0.5 text-[8px] font-black leading-none text-void sm:-right-1 sm:text-[10px]">▲</span>
    </span>
  );
}

/** Entrada padrão dos blocos de cada aba: sobe e aparece, escalonada por `index` (o resto da lista entra junto). */
export function Reveal({
  index = 0,
  step = 0.05,
  max = 9,
  as = "div",
  className,
  children,
}: {
  index?: number;
  step?: number;
  max?: number;
  as?: "div" | "li" | "section";
  className?: string;
  children: React.ReactNode;
}) {
  const Tag = motion[as];
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE, delay: Math.min(index, max) * step }}
    >
      {children}
    </Tag>
  );
}

/** Marca do app: três contas empilhadas, a da frente em rosa. */
/** Emblema do Tavern (T dourado sobre o losango). Cores fixas da marca: não segue o destaque escolhido. */
export function BrandMark({ className = "" }: { className?: string }) {
  return <img src="/brand/emblem.svg" alt="" aria-hidden draggable={false} className={`object-contain ${className}`} />;
}

/** A palavra "TAVERN" desenhada (wordmark da marca). */
export function BrandWordmark({ className = "" }: { className?: string }) {
  return <img src="/brand/wordmark.svg" alt="Tavern" draggable={false} className={`w-auto object-contain ${className}`} />;
}
