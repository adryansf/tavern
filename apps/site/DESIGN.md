---
name: Tavern (site)
description: Página oficial do Tavern — jogos de navegador e idle num só lugar, num app desktop gratuito e open source.
colors:
  gold-hi: "#F8DC94"
  gold: "#CE9849"
  gold-lo: "#9A6626"
  gold-deep: "#764B1B"
  bronze: "#8C622B"
  cream: "#FFF0C2"
  ink: "#161310"
  stone: "#1B1714"
  bg-center: "#2A231C"
  bg-mid: "#191511"
  bg-edge: "#0F0D0B"
typography:
  display:
    fontFamily: "Alegreya Variable, Georgia, serif"
    fontSize: "clamp(2.5rem, 1.6rem + 3.6vw, 4.6rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Alegreya Variable, Georgia, serif"
    fontSize: "clamp(2rem, 1.45rem + 2.2vw, 3.1rem)"
    fontWeight: 800
    lineHeight: 1.08
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Alegreya Variable, Georgia, serif"
    fontSize: "clamp(1.3rem, 1.2rem + 0.35vw, 1.45rem)"
    fontWeight: 700
    lineHeight: 1.2
  body:
    fontFamily: "Onest Variable, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Onest Variable, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
rounded:
  frame: "10px"
  pill: "999px"
spacing:
  gutter: "clamp(1rem, 4vw, 2rem)"
  section: "clamp(4rem, 10vw, 7.5rem)"
  content-max: "72rem"
  wide-max: "84rem"
components:
  button-primary:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0.6rem 1.3rem"
    height: "2.75rem"
  button-quiet:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream}"
    rounded: "{rounded.pill}"
    padding: "0.6rem 1.3rem"
    height: "2.75rem"
  screenshot-frame:
    backgroundColor: "{colors.ink}"
    rounded: "{rounded.frame}"
---

# Design System: Tavern (site)

## Overview

**Creative North Star: "O brasão sobre a mesa escura"**

O site mora no mesmo mundo do app: madeira escura e quente, metal dourado e bronze do emblema "Refined Crest". O ouro
é material, não efeito: aparece onde o emblema o usaria (o botão principal chanfrado, o wordmark, os títulos em
dourado claro), sempre sólido e sem brilho em volta. O resto é tom sobre tom no escuro, com filetes de bronze para
organizar.

A página de produto (Persuade) mostra o app de verdade logo no primeiro olhar: título forte, ação de download à mão e a
captura do painel de contas ocupando a largura. As seções seguintes são listas e registros com filetes, não grades de
cartões. As páginas legais (Read) são uma coluna de leitura calma dentro da mesma moldura.

**Key Characteristics:**
- Tema escuro apenas, paleta importada de `apps/desktop/scripts/brand.mjs` (nunca copiada).
- Títulos numa serifa com cunhas (Alegreya) que ecoa o wordmark; texto em Onest, a fonte do app.
- Profundidade por sombras neutras e filetes de bronze; nada de halo colorido, vidro ou texto em gradiente.
- Um único movimento autoral: a captura do hero sobe e assenta.

## Colors

Uma paleta de taverna: fundos quase pretos e quentes, ouro e bronze como únicos acentos.

### Primary
- **Ouro do brasão** (gold): o corpo do botão principal (chanfrado de gold-hi para gold) e as marcas de lista.
- **Ouro claro** (gold-hi): títulos de destaque (h1, h3), links, anel de foco.

### Secondary
- **Bronze do contorno** (bronze): filetes (`--rule` a 45%, `--rule-strong` a 80%), bordas de moldura, barra de
  rolagem.

### Neutral
- **Creme** (cream): títulos de seção e texto forte; o texto corrido é creme misturado ao fundo (86%), o secundário
  a 62%.
- **Tinta** (ink) e **Pedra** (stone): fundo de botões discretos, avisos e molduras das capturas.
- **Fundo** (bg-center → bg-mid → bg-edge): o gradiente radial de luz de cima que forma a página.

### Named Rules
**A Regra do Ouro Sólido.** Ouro nunca vira gradiente em texto nem brilho em volta de nada. Em texto ele é cor
sólida; em superfície, só o chanfrado do botão principal.

**A Regra das Sombras Neutras.** Sombras são pretas, deslocadas para baixo e difusas (`--shadow-lift`,
`--shadow-deep`). Sombra colorida em fundo escuro está proibida.

## Typography

**Display Font:** Alegreya Variable (com Georgia)
**Body Font:** Onest Variable (com system-ui)

**Character:** Serifas em cunha e um desenho caligráfico dão aos títulos o peso do wordmark TAVERN; a Onest, a mesma
da interface do app, mantém o texto claro e familiar para quem vem das capturas.

### Hierarchy
- **Display** (800, fluida até 4.6rem, entrelinha 1): só o h1 do hero, em ouro claro, até 15ch.
- **Headline** (800, fluida até 3.1rem): títulos de seção (h2), em creme, até 22ch.
- **Title** (700, ~1.3–1.45rem): h3 de itens, em ouro claro; nomes de jogos sobem para o passo 2 em creme.
- **Body** (400, 1rem, 1.6): parágrafos até 60ch; nas páginas legais até 36rem (~75 caracteres).
- **Label** (600, 0.875rem): rótulos de lista (por exemplo "O que é automatizado"), em texto secundário, sem caixa
  alta espaçada.

### Named Rules
**A Regra Sem Sobretítulo.** Nenhum rótulo pequeno acima de um título. O título fala sozinho.

## Layout

Contêiner de 72rem com respiro lateral fluido; o hero usa 84rem para a captura. Seções com 4–7.5rem de respiro
vertical; mais espaço acima de um título que abaixo. Composições em duas colunas assimétricas (4:8, 5:7 ou 7:5) a
partir de 60rem, empilhadas abaixo disso. Listas de itens (garantias de privacidade, formas de apoio, jogos) são linhas
separadas por filetes de bronze. A partir de 360px não há rolagem lateral; a navegação do topo passa para uma
segunda linha abaixo de 44rem.

## Elevation & Depth

Plano por padrão, com tom sobre tom. Só as capturas e os botões ganham sombra, sempre neutra.

### Shadow Vocabulary
- **lift** (`0 1px 0 rgb(0 0 0 / .4), 0 10px 24px -12px rgb(0 0 0 / .85)`): botão principal, miniaturas.
- **deep** (`0 2px 0 rgb(0 0 0 / .35), 0 40px 70px -36px rgb(0 0 0 / .95)`): capturas grandes.

## Shapes

Cantos de 10px nas molduras e avisos; pílulas só em controles pequenos (botões, seletor de idioma). O losango do
emblema aparece como marcador de lista na seção de jogos — uma vez, com função.

## Components

### Buttons
- **Shape:** pílula (999px), altura mínima de 44px.
- **Primary:** chanfrado gold-hi → gold, texto em tinta, realce interno claro em cima e escuro embaixo, sombra lift.
  Um por região: download no hero, Discord na comunidade.
- **Quiet:** borda de bronze forte, fundo de tinta translúcido, texto creme; hover muda a borda para ouro.
- **Focus:** contorno de 2px em ouro claro com 3px de afastamento.

### Screenshot frame
Captura real do modo de demonstração com filete de bronze, cantos de 10px e sombra deep; é um botão que abre a
imagem ampliada num `<dialog>` nativo com botão de fechar desenhado em SVG.

### Lists with rules
Linhas com filete superior de bronze e respiro de 1.4rem; título à esquerda e texto à direita a partir de 44rem.

### Game entry
Nome do jogo em creme, resumo, rótulo "O que é automatizado" e itens marcados com o losango dourado; à direita, as
capturas do jogo em 2×2 com legenda curta. Os dados vêm de `src/games.ts`.

### Navigation
Topo fixo, opaco (sem desfoque), com emblema e wordmark, âncoras, ícones do GitHub e do Discord e o seletor de
idioma em pílula.

## Do's and Don'ts

### Do:
- **Do** importar cores de `brand.mjs` via propriedades CSS e derivar tons com `color-mix`.
- **Do** usar ouro sólido em títulos e links, e o chanfrado só no botão principal.
- **Do** organizar listas com filetes de bronze em vez de cartões.
- **Do** tematizar seleção de texto, barra de rolagem, cursor de texto e `accent-color` com a paleta.
- **Do** manter a captura do hero como o único movimento, só com `prefers-reduced-motion: no-preference`.

### Don't:
- **Don't** usar texto em gradiente, halos ou sombras coloridas, vidro desfocado como enfeite.
- **Don't** usar emoji ou caracteres como ícones; ícones são SVG desenhados.
- **Don't** montar seções como grades de cartões iguais (ícone + título + texto).
- **Don't** carregar fontes, imagens ou scripts de terceiros.
