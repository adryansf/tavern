import { Check } from "lucide-react";
import { LANGS, type Lang, setLang, useItemLabel, useLang } from "@/lib/lang";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  titulo: { pt: "Idioma", en: "Language", es: "Idioma" },
  desc: {
    pt: "O idioma do app inteiro: telas, avisos e nomes dos itens (igual ao jogo). A troca é na hora.",
    en: "The language of the whole app: screens, notices and item names (same as the game). Changes apply instantly.",
    es: "El idioma de toda la app: pantallas, avisos y nombres de los objetos (igual que en el juego). El cambio es inmediato.",
  },
  grupo: { pt: "Idioma do app", en: "App language", es: "Idioma de la app" },
  previaTexto: {
    pt: "Nos itens, afeta casas, bicicletas, fragmentos, ovos e Z-Move; os demais têm um nome só. Prévia:",
    en: "For items, it affects houses, bicycles, fragments, eggs and Z-Moves; other items have a single name. Preview:",
    es: "En los objetos, afecta a casas, bicicletas, fragmentos, huevos y Z-Move; los demás tienen un solo nombre. Vista previa:",
  },
  previa: { pt: "Prévia dos nomes", en: "Name preview", es: "Vista previa de los nombres" },
});

/** Bandeiras simples em SVG (as mesmas cores das do jogo), sem imagem externa. */
const FLAGS: Record<Lang, React.ReactNode> = {
  pt: (
    <svg viewBox="0 0 28 20" aria-hidden className="h-5 w-7 shrink-0 rounded-[3px]">
      <rect width="28" height="20" fill="#009c3b" />
      <path d="M14 3 25 10 14 17 3 10Z" fill="#ffdf00" />
      <circle cx="14" cy="10" r="4" fill="#002776" />
    </svg>
  ),
  en: (
    <svg viewBox="0 0 28 20" aria-hidden className="h-5 w-7 shrink-0 rounded-[3px]">
      <rect width="28" height="20" fill="#f5f5f5" />
      <g fill="#b22234">
        <rect width="28" height="3" />
        <rect y="6" width="28" height="3" />
        <rect y="12" width="28" height="3" />
        <rect y="17" width="28" height="3" />
      </g>
      <rect width="12" height="11" fill="#3c3b6e" />
    </svg>
  ),
  es: (
    <svg viewBox="0 0 28 20" aria-hidden className="h-5 w-7 shrink-0 rounded-[3px]">
      <rect width="28" height="20" fill="#aa151b" />
      <rect y="5" width="28" height="10" fill="#f1bf00" />
    </svg>
  ),
};

/** Itens do servidor que mudam de nome conforme o idioma; servem de prévia ao vivo. */
const EXEMPLOS = ["Common Bicycle", "Key Fragment", "TM Disk Piece", "Shiny Egg"];

/**
 * Idioma do app inteiro (interface e nomes dos itens, como no jogo): ao escolher, tudo muda na hora, sem recarregar.
 * Na primeira abertura segue o idioma do sistema; a escolha fica salva neste computador.
 */
export function LanguageSection() {
  const t = useT();
  const lang = useLang();
  const L = useItemLabel();
  return (
    <section className="space-y-3" aria-labelledby="lang-title">
      <div>
        <h2 id="lang-title" className="section-title">
          {t(m.titulo)}
        </h2>
        <p className="mt-0.5 text-sm text-mute">{t(m.desc)}</p>
      </div>
      <div className="card space-y-4 p-4 sm:p-5">
        <div role="radiogroup" aria-label={t(m.grupo)} className="grid grid-cols-3 gap-2">
          {LANGS.map((l) => {
            const on = l.id === lang;
            return (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setLang(l.id)}
                className={`relative flex min-h-11 items-center justify-center gap-2 rounded-lg border px-2 py-2 text-sm font-medium transition-colors duration-150 ${
                  on ? "border-brand/50 bg-brand/10 text-fg" : "border-transparent bg-tile text-mute hover:bg-raised hover:text-fg"
                }`}
              >
                {FLAGS[l.id]}
                <span className="sm:hidden" aria-hidden>{l.id.toUpperCase()}</span>
                <span className="sr-only sm:not-sr-only sm:truncate">{l.nome}</span>
                {on && <Check className="absolute right-2 top-1/2 size-4 -translate-y-1/2 text-brand max-sm:hidden" aria-hidden />}
              </button>
            );
          })}
        </div>
        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-xs text-mute">{t(m.previaTexto)}</p>
          <ul className="flex flex-wrap gap-1.5" aria-label={t(m.previa)}>
            {EXEMPLOS.map((n) => (
              <li key={n} className="rounded-full bg-tile px-2.5 py-1 text-xs font-medium text-fg">
                {L(n)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
