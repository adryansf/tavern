import { Loader2 } from "lucide-react";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  carregando: { pt: "Carregando a conta…", en: "Loading account…", es: "Cargando la cuenta…" },
});

/** Barra fina sem fim no topo de um bloco que está carregando (posição absoluta: o pai precisa de `relative`). */
export function LoadBar({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] overflow-hidden ${className}`}>
      <span className="absolute inset-y-0 left-0 w-2/5 animate-loadbar rounded-full bg-gradient-to-r from-transparent via-brand to-transparent motion-reduce:animate-none" />
    </span>
  );
}

/** Bloco cinza com brilho passando, no lugar de um valor que ainda não chegou. */
export function Shimmer({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`block animate-shimmer rounded-md bg-[length:200%_100%] motion-reduce:animate-none ${className}`}
      style={{ backgroundImage: "linear-gradient(90deg, rgb(var(--tile)) 0%, rgb(var(--raised)) 50%, rgb(var(--tile)) 100%)" }}
    />
  );
}

/** Selo de status enquanto a conta conecta: spinner + fase, no lugar do "Offline" vermelho. */
export function ConnectingPill({ label, compact = false }: { label: string; compact?: boolean }) {
  return (
    <span
      role="status"
      title={label}
      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-info/10 px-2 py-0.5 text-xs font-semibold text-info sm:px-2.5 sm:py-1"
    >
      <Loader2 className="size-3.5 animate-spin" aria-hidden />
      {!compact && <span className="hidden sm:inline">{label}</span>}
    </span>
  );
}

/** Corpo do card de conta antes do primeiro dado: os mesmos blocos do card, em esqueleto. */
export function AccountCardSkeleton({ label }: { label?: string }) {
  const t = useT();
  return (
    <div className="mt-3 space-y-3" aria-busy="true" aria-label={label ?? t(m.carregando)}>
      <div className="grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-1.5">
            <Shimmer className="h-3 w-16" />
            <Shimmer className="h-7 w-24" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {[0, 1, 2].map((i) => (
          <Shimmer key={i} className="h-12 w-full" />
        ))}
      </div>
      <div className="flex gap-2">
        <Shimmer className="h-8 w-28" />
        <Shimmer className="h-8 w-24" />
        <Shimmer className="h-8 w-24" />
      </div>
    </div>
  );
}
