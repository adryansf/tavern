import { useEffect, useRef } from "react";

/**
 * Pilha de camadas que fecham com Esc (modais, diálogos, popovers, menus).
 *
 * Antes cada camada ouvia o `keydown` sozinha, então um Esc fechava todas de uma vez (ex.: o seletor de equipe e o
 * modal de Detalhes por baixo dele). Agora só a camada aberta por último recebe o Esc. Um campo que use o Esc para si
 * (ex.: desfazer a edição) chama `e.stopPropagation()` no próprio `onKeyDown` e a camada não fecha.
 */
type Entry = { run: () => void };
const stack: Entry[] = [];
let installed = false;

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape" || stack.length === 0) return;
  e.stopImmediatePropagation();
  stack[stack.length - 1]!.run();
}

/** Fecha esta camada com Esc enquanto `active`; camadas abertas depois têm prioridade. */
export function useEscape(handler: () => void, active = true): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    if (!installed && typeof document !== "undefined") {
      document.addEventListener("keydown", onKeyDown);
      installed = true;
    }
    const entry: Entry = { run: () => ref.current() };
    stack.push(entry);
    return () => {
      const i = stack.lastIndexOf(entry);
      if (i !== -1) stack.splice(i, 1);
    };
  }, [active]);
}
