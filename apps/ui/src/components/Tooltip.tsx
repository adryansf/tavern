import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Dica curta ao passar o mouse ou focar pelo teclado. Aparece ACIMA do elemento: no Navegador, logo abaixo dos
 * cabeçalhos fica a janela nativa do jogo, que cobriria qualquer HTML desenhado ali.
 */
export function Tooltip({ label, children, className = "" }: { label: React.ReactNode; children: React.ReactNode; className?: string }) {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef(0);

  const open = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShow(true), 250);
  };
  const close = () => {
    window.clearTimeout(timer.current);
    setShow(false);
    setPos(null);
  };

  useLayoutEffect(() => {
    if (!show || !anchor.current || !tip.current) return;
    const a = anchor.current.getBoundingClientRect();
    const t = tip.current.getBoundingClientRect();
    const left = Math.max(6, Math.min(a.left + a.width / 2 - t.width / 2, window.innerWidth - t.width - 6));
    const above = a.top - t.height - 6;
    // Sem espaço acima (barra do topo da tela): vai para baixo, que ali ainda é interface, não a janela do jogo.
    setPos({ top: above >= 4 ? above : a.bottom + 6, left });
  }, [show]);

  return (
    <span
      ref={anchor}
      className={`inline-flex ${className}`}
      onPointerEnter={open}
      onPointerLeave={close}
      onPointerDown={close}
      onFocus={open}
      onBlur={close}
    >
      {children}
      {show &&
        createPortal(
          <div
            ref={tip}
            role="tooltip"
            style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
            className="pointer-events-none z-[70] max-w-64 rounded-md border border-line-strong bg-raised px-2 py-1 text-xs font-medium leading-snug text-fg shadow-lg"
          >
            {label}
          </div>,
          document.body,
        )}
    </span>
  );
}
