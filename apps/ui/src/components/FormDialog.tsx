import { motion } from "framer-motion";
import { useEffect } from "react";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
});

/** Cores para a inicial de um jogo/conta sem ícone (sempre a mesma cor para o mesmo id). */
export const TINTS = ["#ff8fb1", "#7dd3fc", "#a3e635", "#fbbf24", "#c4b5fd", "#f472b6", "#34d399", "#fb923c"];
export const tintOf = (id: string) => TINTS[[...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length]!;
/** "https://www.lolidle.com/jogar" → "lolidle.com". */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
/** Mensagem de erro de uma chamada ao processo principal, sem o prefixo técnico do Electron. */
export const ipcError = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Modal simples com um formulário (adicionar/editar jogo, adicionar/renomear conta). */
export function FormDialog({
  title, children, submitLabel, busy, error, onSubmit, onClose,
}: {
  title: string;
  children: React.ReactNode;
  submitLabel: string;
  busy?: boolean;
  error?: string | null;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const t = useT();
  useHideDeckViews(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      onClick={() => !busy && onClose()}
      role="presentation"
    >
      <motion.form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: 12, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.15 } }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onSubmit();
        }}
        className="dialog w-full max-w-md p-4 sm:p-5"
      >
        <h2 className="text-lg font-bold leading-tight sm:text-xl">{title}</h2>
        <div className="mt-3 space-y-3">{children}</div>
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        <div className="mt-4 flex justify-end gap-2 sm:mt-5">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            {t(m.cancelar)}
          </button>
          <button type="submit" className="btn border-0 bg-brand font-bold text-void hover:bg-brand-hi" disabled={busy}>
            {submitLabel}
          </button>
        </div>
      </motion.form>
    </motion.div>
  );
}

export function Field({ label, hint, ...props }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input {...props} className="field mt-1.5 w-full" />
      {hint && <span className="mt-1 block text-xs text-mute">{hint}</span>}
    </label>
  );
}
