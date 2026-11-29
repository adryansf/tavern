/** @type {import('tailwindcss').Config} */
const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;

export default {
  plugins: [
    // "rail:" = menu lateral só de ícones: telas médias (<1024px) ou menu recolhido pela pessoa (classe nav-collapsed no <html>).
    ({ addVariant }) => addVariant("rail", ["@media not all and (min-width: 1024px)", ".nav-collapsed &"]),
  ],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Onest"', "system-ui", "sans-serif"],
        display: ['"Bricolage Grotesque"', '"Onest"', "system-ui", "sans-serif"],
      },
      colors: {
        void: c("void"), // fundo da janela
        surface: c("surface"), // cartões
        tile: c("tile"), // blocos dentro de um cartão
        raised: c("raised"), // hover / item escolhido
        fg: c("fg"), // texto principal
        mute: c("mute"), // texto secundário
        line: c("line"), // divisórias
        "line-strong": c("line-strong"),
        edge: c("brand"), // contorno de destaque (foco, item ativo)
        brand: { DEFAULT: c("brand"), hi: c("brand-hi"), deep: c("brand-deep") },
        success: c("success"),
        danger: c("danger"),
        warning: c("warning"),
        info: c("info"),
        coin: c("coin"),
      },
      borderRadius: {
        card: "14px",
        well: "8px",
      },
      keyframes: {
        shimmer: { "0%": { backgroundPosition: "-200% 0" }, "100%": { backgroundPosition: "200% 0" } },
        pulseDot: { "0%,100%": { opacity: 1, transform: "scale(1)" }, "50%": { opacity: 0.5, transform: "scale(0.8)" } },
        // Barra de carregamento sem fim: um trecho que desliza da esquerda para a direita.
        loadbar: { "0%": { transform: "translateX(-100%)" }, "100%": { transform: "translateX(250%)" } },
      },
      animation: {
        pulseDot: "pulseDot 1.8s ease-in-out infinite",
        loadbar: "loadbar 1.4s cubic-bezier(.4,0,.2,1) infinite",
        shimmer: "shimmer 1.6s linear infinite",
      },
    },
  },
};
