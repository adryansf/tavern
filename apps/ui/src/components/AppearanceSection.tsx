import { Check, RotateCcw } from "lucide-react";
import { ACCENTS, BASES, DEFAULT_THEME, css, resetTheme, setTheme, useTheme } from "@/lib/theme";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  titulo: { pt: "Aparência", en: "Appearance", es: "Apariencia" },
  desc: {
    pt: "As cores da interface. A troca é na hora e fica salva neste computador.",
    en: "The interface colors. Changes apply instantly and are saved on this computer.",
    es: "Los colores de la interfaz. El cambio es inmediato y se guarda en este equipo.",
  },
  restaurar: { pt: "Restaurar padrão", en: "Restore default", es: "Restaurar predeterminado" },
  fundo: { pt: "Fundo", en: "Background", es: "Fondo" },
  fundoDesc: { pt: "O tom das superfícies e do texto.", en: "The tone of surfaces and text.", es: "El tono de las superficies y del texto." },
  destaque: { pt: "Cor de destaque", en: "Accent color", es: "Color de acento" },
  destaqueDesc: {
    pt: "Usada no item ativo do menu, nos botões principais e nos gráficos.",
    en: "Used for the active menu item, main buttons and charts.",
    es: "Se usa en el elemento activo del menú, en los botones principales y en los gráficos.",
  },
  outraTitle: { pt: "Escolher outra cor", en: "Pick another color", es: "Elegir otro color" },
  outra: { pt: "Outra cor", en: "Other color", es: "Otro color" },
  outraAria: { pt: "Escolher outra cor de destaque", en: "Pick another accent color", es: "Elegir otro color de acento" },
  escuras: {
    pt: "Cores muito escuras ficam um pouco mais claras, para o texto dos botões continuar legível.",
    en: "Very dark colors are lightened a bit so button text stays readable.",
    es: "Los colores muy oscuros se aclaran un poco para que el texto de los botones siga siendo legible.",
  },
});

/** Configurações → Aparência: fundo e cor de destaque da interface. Vale neste computador e muda na hora. */
export function AppearanceSection() {
  const t = useT();
  const theme = useTheme();
  const custom = !ACCENTS.some((a) => a.hex.toLowerCase() === theme.accent.toLowerCase());
  const isDefault = theme.base === DEFAULT_THEME.base && theme.accent.toLowerCase() === DEFAULT_THEME.accent;

  return (
    <section className="space-y-3" aria-labelledby="appearance-title">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id="appearance-title" className="section-title">
            {t(m.titulo)}
          </h2>
          <p className="mt-0.5 text-sm text-mute">{t(m.desc)}</p>
        </div>
        {!isDefault && (
          <button type="button" className="btn" onClick={resetTheme}>
            <RotateCcw className="size-4" aria-hidden />
            {t(m.restaurar)}
          </button>
        )}
      </div>

      <div className="card divide-y divide-line">
        <div className="space-y-3 px-4 py-4 sm:px-5">
          <div>
            <p className="text-sm font-semibold text-fg">{t(m.fundo)}</p>
            <p className="text-xs text-mute">{t(m.fundoDesc)}</p>
          </div>
          <div role="radiogroup" aria-label={t(m.fundo)} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {BASES.map((b) => {
              const on = b.id === theme.base;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setTheme({ base: b.id })}
                  className={`overflow-hidden rounded-well border text-left transition-colors ${on ? "border-brand" : "border-line hover:border-line-strong"}`}
                >
                  {/* Miniatura: fundo, um cartão com um bloco e o destaque atual. */}
                  <span className="block p-2.5" style={{ background: css(b.void) }} aria-hidden>
                    <span className="block rounded-md p-2" style={{ background: css(b.surface) }}>
                      <span className="mb-1.5 block h-1.5 w-2/3 rounded-full" style={{ background: css(b.fg), opacity: 0.85 }} />
                      <span className="flex items-center gap-1.5 rounded p-1.5" style={{ background: css(b.tile) }}>
                        <span className="size-2 rounded-full" style={{ background: "rgb(var(--brand))" }} />
                        <span className="h-1 flex-1 rounded-full" style={{ background: css(b.mute), opacity: 0.6 }} />
                      </span>
                    </span>
                  </span>
                  <span className={`flex items-center justify-between px-2.5 py-1.5 text-sm font-medium ${on ? "text-fg" : "text-mute"}`}>
                    {t(b.label)}
                    {on && <Check className="size-4 text-brand" aria-hidden />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3 px-4 py-4 sm:px-5">
          <div>
            <p className="text-sm font-semibold text-fg">{t(m.destaque)}</p>
            <p className="text-xs text-mute">{t(m.destaqueDesc)}</p>
          </div>
          <div role="radiogroup" aria-label={t(m.destaque)} className="flex flex-wrap items-center gap-2.5">
            {ACCENTS.map((a) => {
              const on = a.hex.toLowerCase() === theme.accent.toLowerCase();
              return (
                <button
                  key={a.hex}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={t(a.label)}
                  title={t(a.label)}
                  onClick={() => setTheme({ accent: a.hex })}
                  className={`flex size-9 items-center justify-center rounded-full ring-offset-2 ring-offset-surface transition-shadow ${on ? "ring-2 ring-fg" : "hover:ring-2 hover:ring-line-strong"}`}
                  style={{ background: a.hex }}
                >
                  {on && <Check className="size-4 text-void" aria-hidden />}
                </button>
              );
            })}
            <label
              title={t(m.outraTitle)}
              className={`relative flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors ${custom ? "border-brand text-fg" : "border-line text-mute hover:border-line-strong hover:text-fg"}`}
            >
              <span className="size-4 rounded-full" style={{ background: custom ? theme.accent : "conic-gradient(#ff8fb1, #ffab7a, #b9e769, #4fd8d0, #6fc3ff, #a99bff, #ff8fb1)" }} aria-hidden />
              {t(m.outra)}
              <input type="color" value={theme.accent} onChange={(e) => setTheme({ accent: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t(m.outraAria)} />
            </label>
          </div>
          <p className="text-xs text-mute">{t(m.escuras)}</p>
        </div>
      </div>
    </section>
  );
}
