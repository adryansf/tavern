# Site do Tavern — design

Data: 2026-11-29 · Endereço: `https://tavern.adryanfreitas.dev`

## Intenção

O Tavern precisa de uma página oficial para onde apontar posts em redes sociais e que apareça no Google. Quem chega
deve entender o que o app faz, baixar o instalador certo para o seu sistema em um clique, entrar no Discord, ver o
código no GitHub e, se quiser, apoiar pelo Ko-fi ou pelo LivePix.

## Objetivos

- Baixar o instalador certo com o mínimo de atrito: o sistema de quem visita é detectado e o botão principal já
  aponta para o arquivo dele; todas as outras opções ficam a um clique.
- Ser encontrado e compartilhável: páginas pré-renderizadas, título/descrição por idioma, imagem de prévia, sitemap,
  `hreflang`, dados estruturados.
- Português e inglês, com o mesmo conteúdo.
- Sempre apontar para a última versão sem trabalho manual: cada release estável reconstrói o site.
- Integrar Discord (convite), GitHub (repositório e releases) e apoio (Ko-fi, LivePix único e mensal).
- Medir de forma anônima quantas pessoas chegam, de onde vêm e o que clicam (ver "Medição").

## Não objetivos

- Contador de membros/online do Discord ou qualquer dado ao vivo.
- Espanhol (o app tem; o site não, por ora).
- Blog, changelog próprio, newsletter, login, formulários, back-end.
- Rastrear pessoas: nada de cookies, perfis, gravação de sessão ou identificação entre visitas.
- Coletar qualquer coisa sem consentimento, ou condicionar o uso do site ao consentimento.

## Anti-objetivos (falharia mesmo funcionando)

- Um botão de download que leva ao arquivo errado (sistema ou arquitetura errados) ou a uma versão velha.
- Mexer no site disparar uma versão nova do app (o `version.yml` versiona merges na `main`).
- Parecer site de vírus: instaladores sem assinatura sem explicação do aviso do SmartScreen/Gatekeeper.
- Prometer o que o app não faz ou usar marcas de terceiros (PokéIdle, Nintendo) como se fossem do projeto.
- Mostrar dados reais de contas: só as capturas do modo de demonstração em `docs/images`.

## Restrições

- **Framework:** TanStack Start (React), decisão do autor, com pré-renderização estática.
- **Hospedagem:** GitHub Pages do repositório `adryansf/tavern`, domínio próprio `tavern.adryanfreitas.dev` via
  CNAME (o DNS fica com o autor).
- **Pasta `apps/site`, fora do workspace pnpm** (decisão do construtor-revisor, ver abaixo): o site é um projeto
  pnpm próprio, com `package.json` e `pnpm-lock.yaml` dentro de `apps/site`, e o `pnpm-workspace.yaml` ganha
  `!apps/site`. Motivo: o `version.yml` só deixa de versionar um push quando **todos** os arquivos mudados estão no
  `paths-ignore`; se o site usasse o lockfile da raiz, qualquer dependência nova do site mexeria no
  `pnpm-lock.yaml` raiz e soltaria uma versão do app. Com lockfile próprio, `apps/site/**` no `paths-ignore` basta.
  Node 24, pnpm 10, TypeScript ~5.9. Os testes do site rodam com o Vitest do próprio site.
- **Importar a marca:** o site importa `apps/desktop/scripts/brand.mjs` por caminho relativo (é ESM puro, sem
  dependências), então estar fora do workspace não atrapalha.
- **CI existente:** ações do GitHub ficam fixadas por SHA, como nos workflows atuais. Como o site está fora do
  workspace, o `pnpm typecheck` da raiz não o cobre; o `ci.yml` ganha passos próprios (instalar em `apps/site`,
  typecheck, testes, build).
- **Release automática:** `version.yml` ignora `docs/**`, `README.md`, `LICENSE` e `.github/**`. O site entra nessa
  lista (`apps/site/**`) para não gerar versão do app.
- **Eventos do `GITHUB_TOKEN`:** uma release publicada pelo Actions não dispara outros workflows; só
  `workflow_dispatch`/`repository_dispatch` funcionam. O release precisa chamar o deploy do site explicitamente.

## Abordagens consideradas

| | Como | Prós | Contras |
|---|---|---|---|
| **A (escolhida)** | Estático pré-renderizado no GitHub Pages, no monorepo; dados da release lidos no build; release reconstrói o site | Grátis, tudo no GitHub, o mais rápido para Google e prévias | Nada ao vivo (não é necessário) |
| B | SSR no Cloudflare Workers, dados a cada visita com cache | Sempre atualizado, abre espaço para back-end | Mais uma conta e deploy, sem ganho real hoje |
| C | Estático no Cloudflare Pages/Vercel | Prévia por PR | Outro serviço sem ganho essencial sobre A |

O autor escolheu **A**: o conteúdo só muda quando sai versão, e o único dado ao vivo cogitado (online no Discord) foi
descartado. Migrar para B depois não exige refazer o site.

## Decisões

### Rotas e idiomas

- Português em `/`, inglês em `/en`. Páginas legais (ver "Privacidade, LGPD e cookies"):
  - `/privacidade` e `/en/privacy`: aviso de privacidade **do site**;
  - `/privacidade/app` e `/en/privacy/app`: aviso de privacidade **do app** (`docs/PRIVACY.md`);
  - `/termos` e `/en/terms`: termos de uso do app (`docs/TERMS.md`).
- Seletor 🇧🇷/🌎 no topo, levando à página equivalente no outro idioma.
- Sem redirecionamento automático. Em `/`, se o idioma do navegador não começar com `pt`, aparece uma faixa
  "View in English?" que pode ser fechada (a escolha fica em `localStorage`).
- `<html lang>`, `hreflang` (`pt-BR`, `en`, `x-default` → `/`) e canonical em todas as páginas.
- Textos em dicionários tipados (`pt` e `en` com as mesmas chaves, checado pelo TypeScript); sem biblioteca de i18n.
- Os documentos legais do app são renderizados a partir de `docs/PRIVACY.md` e `docs/TERMS.md` no build, para não
  duplicar texto. Eles existem só em português: em `/en/...` aparecem em português com um aviso em inglês dizendo
  que o documento oficial está em português.
- **Fontes, scripts e imagens são servidos pelo próprio site** (sem Google Fonts, CDN ou incorporações de terceiros,
  como widgets do Discord ou vídeos). O único serviço externo é o PostHog, e só com consentimento.

### Página inicial (mesma estrutura nos dois idiomas)

1. **Topo:** emblema + TAVERN, âncoras (Recursos, Download, Comunidade, Apoie), seletor de idioma.
2. **Hero:** título e subtítulo ("Seus jogos de navegador e idle num só lugar. Várias contas lado a lado. Grátis e
   open source."), botão principal de download do sistema detectado, botão do Discord, versão atual e link do
   GitHub, captura `contas.png`.
3. **Recursos:** várias contas lado a lado (`navegador.png`), automação opcional do PokéIdle (`mapa.png`, `pvp.png`,
   `mercado.png`, `colecao.png`), outros jogos pelo endereço, alertas no Discord e no Telegram. Textos baseados no
   README, sem prometer além dele. A automação é descrita como opcional e desligada por padrão.
4. **Privacidade:** cofre criptografado com senha mestra, dados só no computador, telemetria desligada até permitir.
5. **Download:** abas Windows | macOS | Linux, abrindo na do sistema detectado (ver "Downloads").
   Bloco "O Windows/macOS avisou?" com os passos do README (SmartScreen: Mais informações → Executar assim mesmo;
   Gatekeeper: Control + clique → Abrir, ou Ajustes → Privacidade e Segurança). Requisitos: Windows 10+, macOS 12+.
6. **Comunidade:** card do Discord (pedidos de jogos, enquetes, ajuda, chats em português e inglês) com o convite
   `https://discord.gg/JN5jzrEEMe`; card do GitHub (código, bugs, releases).
7. **Apoie:** o app é e continua gratuito; ☕ Ko-fi (cartão/PayPal) `https://ko-fi.com/adryansf`; 💠 LivePix (Pix)
   único `https://livepix.gg/adryansf/apoiador-supporter` e mensal
   `https://livepix.gg/adryansf/apoiador-mensal-monthly-supporter`; benefícios (cargos 💚 Apoiador e 💜 Apoiador
   Mensal no Discord, canal e voz de apoiadores, tag nos pedidos) e "conecte o Discord na plataforma para receber o
   cargo".
8. **Rodapé:** GPL-3.0-or-later, links de Privacidade e Termos, GitHub, Discord, e o aviso de não afiliação do README
   (PokéIdle, Nintendo, The Pokémon Company, Game Freak).

Os links externos (Discord, Ko-fi, LivePix, GitHub) ficam num único módulo de configuração do site.

### Downloads

- **Fonte:** no build, a API do GitHub `GET /repos/adryansf/tavern/releases/latest` (que já ignora rascunhos e
  pré-releases), autenticada com o `GITHUB_TOKEN` no CI e sem token localmente.
- **Classificação dos assets** por nome `Tavern-<versão>-<os>-<arch>.<ext>`, ignorando `.blockmap` e `latest*.yml`:
  - Windows: `win.exe` (sem arch) = instalador universal, botão principal; `win-x64.exe` e `win-arm64.exe` como
    alternativas.
  - macOS: `.dmg` para Apple Silicon (`arm64`) e Intel (`x64`); `.zip` como alternativa.
  - Linux: `.AppImage`, `.deb`, `.tar.gz` para x64 e ARM64. Aliases de x64: `x64`, `amd64`, `x86_64`.
  - Exibe tamanho de cada arquivo (do `size` do asset).
- **Detecção no navegador:** sistema via `navigator.userAgentData` com fallback no user agent. Arquitetura via
  `userAgentData.getHighEntropyValues(['architecture'])` quando existir. No macOS, sem sinal confiável, o botão
  principal é Apple Silicon e o Intel aparece logo abaixo. No Linux o principal é o `.AppImage` x64. Celular ou
  sistema desconhecido: botão "Ver downloads" que leva à seção.
- **HTML pré-renderizado** sai com o botão genérico ("Baixar" → seção de download) e a detecção troca o botão após a
  hidratação, para a página indexada não ficar presa a um sistema.
- **Falha da API no build:** o build não quebra; os botões apontam para
  `https://github.com/adryansf/tavern/releases/latest` e a versão não é exibida.

### Busca e compartilhamento

- `title`, `description`, Open Graph e Twitter Card por idioma; imagem de prévia 1200×630 por idioma gerada no build
  a partir de `apps/desktop/scripts/brand.mjs` (emblema, wordmark, frase do hero), com `@resvg/resvg-js`, que já é
  dependência da raiz.
- `sitemap.xml` com as seis URLs e alternâncias de idioma; `robots.txt` liberando tudo e apontando o sitemap.
- JSON-LD `SoftwareApplication` (nome, sistemas, preço 0, licença, versão, URL de download).
- Favicon e ícones a partir dos ícones já gerados em `apps/desktop/build/icons`.
- Página 404 própria (`404.html`, que o GitHub Pages serve).

### Visual

- Paleta e emblema de `brand.mjs` (dourado sobre fundo escuro quente). O site importa a paleta de lá em vez de
  copiar valores, para não divergir da marca do app.
- Tema escuro apenas, como a marca. Responsivo até 360 px de largura.
- Pouca animação (respeitando `prefers-reduced-motion`); nada que atrase o primeiro conteúdo.

### Medição

Escolha do autor: **PostHog + Google Search Console**, em conformidade com a LGPD (ver a seção seguinte).

- **Projeto PostHog separado** ("Tavern Site") na mesma conta US do app, para não misturar com a telemetria do app,
  que tem promessas próprias em `docs/TELEMETRY_SETUP.md`.
- **Só depois do consentimento.** Antes de "Permitir", o SDK nem é baixado: o `posthog-js` (empacotado pelo site,
  sem CDN) é carregado por import dinâmico após o consentimento.
- **Configuração mínima:** sem cookies nem armazenamento no navegador pelo SDK (`persistence: 'memory'` ou o modo
  cookieless do SDK), sem perfis de pessoa, sem autocapture, sem gravação de sessão, sem pesquisas/feature flags,
  geolocalização por IP desligada.
- **"Discard client IP data" ligado** no projeto, como no app. Consequência: sem país/cidade. A origem vem do
  referrer, das UTMs e do idioma do navegador.
- **Retenção de 1 ano** configurada no projeto, igual ao app.
- **Eventos** (nomes e propriedades fixos, nada além disso):
  - `$pageview` (com `$referrer` e UTMs que o SDK já lê da URL) e o idioma da página;
  - `download_clicked` `{ os, arch, format, version, detected: boolean }`;
  - `discord_clicked`, `github_clicked` `{ location }` (hero, comunidade, rodapé);
  - `support_clicked` `{ platform: 'kofi' | 'livepix_unico' | 'livepix_mensal' }`;
  - `language_switched` `{ to }`.
- **Chave e host no build:** `POSTHOG_SITE_KEY` e `POSTHOG_HOST` como variáveis do repositório no workflow do site.
  Sem chave (dev local, forks), não há banner de consentimento e nada é enviado.
- **Google Search Console:** propriedade de domínio `tavern.adryanfreitas.dev` verificada por TXT no DNS e o
  `sitemap.xml` enviado. Nenhum código no site e nenhum dado de visitante envolvido.
- **Downloads reais:** continuam no contador de cada asset das releases do GitHub; o site não tenta substituí-lo.
- **Consequência aceita:** só entram nas estatísticas as visitas de quem permitir. Search Console e o contador de
  downloads não dependem disso.

### Privacidade, LGPD e cookies

Pedido do autor: estar em conformidade com a LGPD e com as regras de cookies. A abordagem segue a mesma postura do
app (`docs/PRIVACY.md`), que já trata o PostHog como coleta opcional por consentimento e baseia a transferência para os
EUA no consentimento específico (LGPD, art. 33, VIII). Também atende ao Guia Orientativo de Cookies da ANPD e cobre
visitantes de fora do Brasil (GDPR/ePrivacy), já que o site tem versão em inglês.

**Banner de consentimento**
- Aparece na primeira visita, nos dois idiomas, sem bloquear a página (nada de "cookie wall"; o site funciona igual
  com recusa).
- Texto curto: o que é medido (visitas e cliques, de forma anônima), por quem (PostHog, nos EUA), por quanto tempo
  (1 ano), que não usa cookies, e link para o aviso de privacidade do site.
- Dois botões de **mesmo destaque**: "Agora não" e "Permitir" (como o convite do app). Fechar o banner sem escolher
  conta como "Agora não" nesta página, e ele volta na próxima página até haver uma escolha.
- Nada pré-marcado; nada é enviado antes de "Permitir".
- Com Global Privacy Control (`navigator.globalPrivacyControl`) ligado, o site trata como recusa e não mostra o banner.

**Registro e revogação**
- A escolha fica no `localStorage` (`{ escolha, data, versão do aviso }`), estritamente necessário para lembrar a
  decisão. Serve também de registro local da escolha, como no app.
- Link **"Preferências de privacidade"** no rodapé de todas as páginas reabre o banner. Revogar é tão fácil quanto
  aceitar: ao mudar para "Agora não", uma trava do site torna os envios no-ops e o `before_send` do SDK descarta
  qualquer evento; sem fila de envio (`request_batching: false`), nada capturado antes fica para sair depois. Não se
  usa `opt_out_capturing`, que gravaria a recusa no localStorage/cookie: o SDK não deixa nada guardado no navegador.
- O banner volta quando a versão do aviso do site mudar de forma que afete a coleta, ou 12 meses depois da escolha.

**Aviso de privacidade do site** (novo, em `docs/PRIVACY_SITE.md` e `docs/PRIVACY_SITE.en.md`, renderizado em
`/privacidade` e `/en/privacy`; a versão em português prevalece). Segue a estrutura e os fatos do aviso do app:
- controlador e contato (os mesmos do app, incluindo a dispensa de encarregado por pequeno porte);
- o que o site trata: (1) acesso à página pelo GitHub Pages (IP e dados técnicos da conexão, registrados pelo GitHub
  como hospedeiro, com link para a declaração de privacidade do GitHub); (2) estatísticas opcionais do PostHog, com a
  lista exata de eventos e propriedades da seção "Medição";
- finalidades (entender de onde vêm as visitas e quais downloads/links interessam) e base legal (consentimento);
- destinatários e transferência internacional (PostHog, Inc., EUA; art. 33, VIII, e o DPA do provedor);
- retenção (1 ano no PostHog; a escolha fica no navegador até a pessoa limpar os dados do site);
- **cookies e armazenamento local:** o site não usa cookies; tabela com cada item do `localStorage` (escolha de
  consentimento; faixa de idioma fechada), finalidade e duração;
- links externos (Discord, GitHub, Ko-fi, LivePix) levam a serviços com políticas próprias; o site não envia dados a
  eles;
- direitos do titular (LGPD, art. 18) pelo e-mail de contato, lembrando que as estatísticas são anônimas e, em
  geral, não permitem localizar uma pessoa;
- público: o site é aberto, mas o app é para maiores de 18 anos, e as estatísticas não devem ser permitidas por
  menores;
- versão e data de atualização no topo.

O texto é redigido pelo construtor a partir desses fatos e **revisado pelo autor antes de publicar**. Recomenda-se
revisão jurídica; este design não substitui orientação de advogado.

### Deploy

- Workflow novo `.github/workflows/site.yml`:
  - gatilhos: push na `main` com mudança em `apps/site/**` ou `docs/PRIVACY*.md`/`docs/TERMS.md`/`docs/images/**`,
    e `workflow_dispatch`;
  - instala, gera o site com `GITHUB_TOKEN`, publica com `actions/upload-pages-artifact` + `actions/deploy-pages`
    (fixados por SHA), permissões mínimas (`pages: write`, `id-token: write`, `contents: read`);
  - o artefato inclui o arquivo `CNAME` com `tavern.adryanfreitas.dev`.
- `release.yml`: depois de publicar uma release **estável**, `gh workflow run site.yml`. Precisa de `actions: write`
  no job de release **e** no job de `version.yml` que chama o `release.yml` (`uses: ./.github/workflows/release.yml`),
  porque um workflow chamado não pode ter mais permissões do que quem o chama. Quando o `release.yml` roda por tag ou
  manualmente, a permissão do próprio job vale.
- `version.yml`: adicionar `apps/site/**` ao `paths-ignore`.
- CI (`ci.yml`): incluir o build do site, para quebrar no PR e não só no deploy.
- Passos manuais do autor (documentados no README do site): ativar Pages com fonte "GitHub Actions", criar o CNAME
  `tavern` → `adryansf.github.io` no DNS de `adryanfreitas.dev`, marcar "Enforce HTTPS"; criar o projeto "Tavern
  Site" no PostHog com "Discard client IP data" e cadastrar `POSTHOG_SITE_KEY`/`POSTHOG_HOST`; verificar o domínio
  no Search Console e enviar o sitemap.

### Ligações de volta

- README do repositório: link para o site e para o Discord.
- Discord: o `config.mjs` passa a citar o site em `#boas-vindas-welcome` (aplicado com `setup.mjs
  --atualizar-mensagens`).

## Deixado ao construtor

- Estrutura interna de componentes, nomes de arquivos, CSS (Tailwind ou CSS puro) e fontes (auto-hospedadas),
  desde que respeitem a marca e o desempenho.
- Redação final dos textos dentro do que está descrito acima, nos dois idiomas.
- Testes: ao menos a classificação dos assets da release (incluindo os aliases e o `win.exe` universal), a escolha
  do download pelo sistema/arquitetura, a paridade das chaves dos dicionários `pt`/`en` e o consentimento (nada é
  carregado nem enviado antes de "Permitir"; GPC conta como recusa; revogar para os envios; o banner volta com versão
  nova do aviso ou após 12 meses).
- Se os documentos legais em inglês não existirem: o construtor não traduz texto jurídico; usa o aviso descrito em
  "Rotas e idiomas".

## Revisão do construtor

Um revisor leu este documento como construtor. As duas perguntas dele foram resolvidas sem mudar o que o autor pediu:
lockfile e releases (site fora do workspace, acima) e privacidade do site (nota factual, acima). Ele também apontou a
permissão `actions: write` no `version.yml`, já incluída em "Deploy".
