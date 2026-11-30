import { HelpCircle, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEscape } from "@/lib/escape";
import { msgs, useT } from "@/lib/i18n";
import { NOTA_MERCADO_MIN, selosDe, type Degrau, type SelosInput } from "@/lib/selos";
import { fmtDec } from "@/lib/utils";

const m = msgs({
  verLegenda: {
    pt: "Ver significado dos selos (P, IV, Q, N)",
    en: "View badge legend (P, IV, Q, N)",
    es: "Ver significado de los sellos (P, IV, Q, N)",
  },
  legenda: { pt: "Legenda", en: "Legend", es: "Leyenda" },
  legendaAria: {
    pt: "Legenda dos selos de atributos",
    en: "Attribute badge legend",
    es: "Leyenda de los sellos de atributos",
  },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  selosTitle: {
    pt: "Selos deste Pokémon",
    en: "This Pokémon's badges",
    es: "Sellos de este Pokémon",
  },
  entendendoSelos: {
    pt: "Entendendo os selos (P, IV, Q, N)",
    en: "Understanding the badges (P, IV, Q, N)",
    es: "Entendiendo los sellos (P, IV, Q, N)",
  },
  pDesc: {
    pt: "Potência (P1 a P5): bônus permanente em todos os stats (+0% a +100%).",
    en: "Potency (P1 to P5): permanent bonus to all stats (+0% to +100%).",
    es: "Potencia (P1 a P5): bonus permanente en todos los stats (+0% a +100%).",
  },
  ivDesc: {
    pt: "IV somado (6 a 192): soma dos 6 IVs sorteados na captura.",
    en: "IV total (6 to 192): sum of the 6 IVs rolled on catch.",
    es: "IV sumado (6 a 192): suma de los 6 IV sorteados en la captura.",
  },
  qDesc: {
    pt: "Qualidade (0,8 a 1,8): multiplicador de nascimento dos stats.",
    en: "Quality (0.8 to 1.8): birth stat multiplier.",
    es: "Calidad (0,8 a 1,8): multiplicador de nacimiento de los stats.",
  },
  nDesc: {
    pt: "Nota (0 a 10): força geral dentro da espécie (Mercado a partir de {min}).",
    en: "Score (0 to 10): overall strength within the species (Market from {min}).",
    es: "Nota (0 a 10): fuerza general dentro de la especie (Mercado desde {min}).",
  },
  cores: { pt: "Cores por raridade:", en: "Rarity colors:", es: "Colores por rareza:" },
  t1: { pt: "Comum", en: "Common", es: "Común" },
  t2: { pt: "Bom", en: "Good", es: "Bueno" },
  t3: { pt: "Raro", en: "Rare", es: "Raro" },
  t4: { pt: "Épico", en: "Epic", es: "Épico" },
  t5: { pt: "Topo", en: "Top", es: "Tope" },
});

/** Soma dos IVs quando a ficha só traz o valor de cada stat. */
const ivSoma = (ivs?: Record<string, number> | null) => (ivs ? Object.values(ivs).reduce((s, v) => s + (Number(v) || 0), 0) : null);

/** Dados em qualquer um dos formatos que o painel recebe: ficha do jogo, linha do inventário, linha do PVP. */
export interface SelosFonte {
  potencia?: number | null;
  potency?: number | null;
  ivTotal?: number | null;
  ivs?: Record<string, number> | null;
  quality?: number | null;
  nota?: number | null;
  grade?: number | null;
}

export function selosDaFonte(p: SelosFonte | null | undefined): SelosInput {
  return {
    potencia: p?.potencia ?? p?.potency ?? null,
    iv: p?.ivTotal ?? ivSoma(p?.ivs),
    quality: p?.quality ?? null,
    nota: p?.nota ?? p?.grade ?? null,
  };
}

/** Calcula posição fixa ancorada a um elemento, evitando sair da viewport. */
function useAnchoredPopover(
  open: boolean,
  anchorRef: React.RefObject<HTMLElement | null>,
  popRef: React.RefObject<HTMLDivElement | null>,
  width: number,
  onClose: () => void,
) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useEscape(onClose, open);

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return;
    const place = () => {
      if (!anchorRef.current) return;
      const r = anchorRef.current.getBoundingClientRect();
      const popW = Math.min(width, window.innerWidth - 16);
      const popH = popRef.current?.offsetHeight ?? 180;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - popW - 8));
      const fitsBelow = r.bottom + 6 + popH <= window.innerHeight - 8;
      const top = fitsBelow ? r.bottom + 6 : Math.max(8, r.top - 6 - popH);
      setPos({ left, top });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, anchorRef, popRef, width]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!anchorRef.current?.contains(target) && !popRef.current?.contains(target)) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open, anchorRef, popRef, onClose]);

  return pos;
}

/**
 * Selos P / IV / Q / N coloridos pelo quão bom é cada atributo (cinza, verde, azul, roxo, dourado), como no jogo.
 * `compact` reduz o tamanho para cartões apertados.
 * Com `interactive`, tocar/clicar abre um popover com o significado de cada selo (amigável para celular).
 */
export function PokemonSelos({
  pk,
  compact = false,
  interactive = false,
  className = "",
}: {
  pk: SelosFonte | null | undefined;
  compact?: boolean;
  interactive?: boolean;
  className?: string;
}) {
  const t = useT(); // os títulos dos selos são traduzidos em selosDe: re-renderiza ao trocar o idioma
  const selos = selosDe(selosDaFonte(pk));
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const pos = useAnchoredPopover(open && interactive, triggerRef, popRef, 288, () => setOpen(false));

  if (!selos.length) return null;

  const chips = selos.map((s) => (
    <span key={s.key} className={`selo t${s.tier} ${compact ? "selo-sm" : ""}`} title={s.title} aria-label={s.title}>
      {s.text}
    </span>
  ));

  if (!interactive) {
    return <span className={`flex flex-wrap items-center ${compact ? "gap-1" : "gap-1.5"} ${className}`}>{chips}</span>;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-label={t(m.verLegenda)}
        title={t(m.verLegenda)}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex max-w-full flex-wrap items-center rounded-md text-left transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${compact ? "gap-1" : "gap-1.5"} ${className}`}
      >
        {chips}
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label={t(m.selosTitle)}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: "min(288px, calc(100vw - 16px))" }}
            className="dialog z-[70] space-y-2 p-3 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-fg">{t(m.selosTitle)}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t(m.fechar)}
                className="inline-flex size-6 items-center justify-center rounded-full text-mute hover:bg-raised hover:text-fg"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </div>
            <ul className="space-y-1.5">
              {selos.map((s) => (
                <li key={s.key} className="flex items-start gap-2">
                  <span className={`selo t${s.tier} selo-sm shrink-0`}>{s.text}</span>
                  <span className="leading-snug text-mute">{s.title}</span>
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Botão compacto "Legenda" que explica os selos P / IV / Q / N e as cores de raridade (toque e clique). */
export function SelosLegendButton({ className = "" }: { className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const pos = useAnchoredPopover(open, triggerRef, popRef, 320, () => setOpen(false));

  const tiers: { tier: Degrau; label: string; sample: string }[] = [
    { tier: 1, label: t(m.t1), sample: "P1" },
    { tier: 2, label: t(m.t2), sample: "P2" },
    { tier: 3, label: t(m.t3), sample: "P3" },
    { tier: 4, label: t(m.t4), sample: "P4" },
    { tier: 5, label: t(m.t5), sample: "P5" },
  ];

  const items: { badge: string; tier: Degrau; desc: string }[] = [
    { badge: "P3", tier: 3, desc: t(m.pDesc) },
    { badge: "IV 162", tier: 3, desc: t(m.ivDesc) },
    { badge: `Q ${fmtDec(1.72, 2)}`, tier: 4, desc: t(m.qDesc) },
    { badge: `N ${fmtDec(5.4, 1)}`, tier: 2, desc: t(m.nDesc, { min: fmtDec(NOTA_MERCADO_MIN, 1) }) },
  ];

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-label={t(m.legendaAria)}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1 rounded-full border border-line bg-tile px-2.5 py-1 text-xs font-medium text-mute transition-colors hover:border-line-strong hover:text-fg ${className}`}
      >
        <HelpCircle className="size-3.5" aria-hidden />
        <span>{t(m.legenda)}</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label={t(m.legendaAria)}
            style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: "min(320px, calc(100vw - 16px))" }}
            className="dialog z-[70] space-y-2.5 p-3 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-fg">{t(m.entendendoSelos)}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t(m.fechar)}
                className="inline-flex size-6 items-center justify-center rounded-full text-mute hover:bg-raised hover:text-fg"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </div>
            <ul className="space-y-1.5">
              {items.map((it) => (
                <li key={it.badge} className="flex items-start gap-2">
                  <span className={`selo t${it.tier} selo-sm shrink-0`}>{it.badge}</span>
                  <span className="leading-snug text-mute">{it.desc}</span>
                </li>
              ))}
            </ul>
            <div className="border-t border-line pt-2">
              <div className="mb-1.5 font-semibold text-fg">{t(m.cores)}</div>
              <div className="flex flex-wrap gap-1.5">
                {tiers.map((trItem) => (
                  <span key={trItem.tier} className={`selo t${trItem.tier} selo-sm`}>
                    {trItem.label}
                  </span>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
