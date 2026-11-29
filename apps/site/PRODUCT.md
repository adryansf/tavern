# Product

<!-- impeccable:product-schema 1 -->

> Escopo: o site público do Tavern (`apps/site`). O app desktop é descrito no `README.md` da raiz, que é a fonte
> dos fatos. Registrado a partir do briefing do autor e do repositório (sem entrevista interativa nesta rodada);
> nada aqui vai além do README.

## Platform

web

## Users

- **Jogadores de jogos de navegador e idle** que chegam por posts em redes sociais ou pelo Google, em português ou
  em inglês, quase sempre sem conhecer o projeto. Muitos jogam com mais de uma conta.
- Situação típica: abriram um link no celular ou no computador e decidem em segundos se aquilo é sério, seguro e
  serve para eles.
- Trabalho, em ordem: entender o que é o Tavern → baixar o instalador certo para o sistema → entrar no Discord
  (pedidos de jogos, enquetes, ajuda) → opcionalmente apoiar (Ko-fi; LivePix único e mensal).

## Product Purpose

Página oficial do Tavern, um app desktop gratuito e open source (GPL-3.0-or-later) para Windows, macOS e Linux que
junta jogos de navegador e idle num só lugar. Sucesso: quem chega entende o app, baixa o arquivo certo sem errar o
sistema ou a arquitetura, e encontra a comunidade.

## Positioning

O assunto do site é o **Tavern**, não um jogo específico.

- Jogos de navegador e idle num só lugar, num app desktop.
- Até 4 contas lado a lado, cada uma com perfil e login isolados — o motivo principal de existir.
- Qualquer jogo de navegador entra pelo endereço.
- Alertas no Discord e no Telegram; cofre local criptografado; telemetria só com permissão.
- Gratuito de verdade (sem plano pago nem recurso bloqueado) e código aberto.
- Automação opcional em alguns jogos (hoje só o PokéIdle), sempre desligada até a pessoa ativar em cada conta. Os
  detalhes de cada jogo ficam na seção "Jogos com automação", que é uma lista feita para crescer com os pedidos e
  enquetes da comunidade no Discord. Hero, Recursos, Privacidade, meta description e imagem de prévia falam do
  Tavern.

## Operating Context

- O site é estático (TanStack Start pré-renderizado, GitHub Pages, `tavern.adryanfreitas.dev`) e é reconstruído a
  cada release estável; o botão principal detecta o sistema e aponta para o instalador certo.
- Os instaladores ainda não são assinados: o site precisa explicar os avisos do SmartScreen e do Gatekeeper.
- Comunidade no Discord; código e releases no GitHub; apoio pelo Ko-fi e pelo LivePix.

## Capabilities and Constraints

- Português (padrão, `/`) e inglês (`/en/`) com o mesmo conteúdo; documentos legais do app só em português.
- Nenhuma requisição a terceiros (fontes, CDNs, imagens, embeds); só o PostHog, e só depois do consentimento.
- Sem cookies; estatísticas anônimas apenas com "Permitir", e "Agora não" com o mesmo destaque.
- Acessível e responsivo até 360 px, com `prefers-reduced-motion` respeitado.
- Não há: contador do Discord, dados ao vivo, blog, changelog, login, formulários, back-end, espanhol no site.

## Brand Commitments

- Marca fixa vinda do app (`apps/desktop/scripts/brand.mjs`): emblema "Refined Crest" em ouro e bronze, wordmark
  TAVERN, paleta escura e quente. O site importa a marca; nunca copia valores.
- Tema escuro apenas.
- Voz: direta, concreta, sem exagero; fala de recursos que existem, em frases curtas.
- Não usar marcas de terceiros (PokéIdle, Nintendo, The Pokémon Company, Game Freak) como se fossem do projeto; o
  aviso de não afiliação fica no rodapé.

## Evidence on Hand

- Capturas reais do modo de demonstração (contas e dados fictícios) em `docs/images` (1440×900): `contas` e
  `navegador` mostram o Tavern; `mapa`, `pvp`, `mercado` e `colecao` são da automação do PokéIdle e só aparecem na
  seção de jogos.
- Jogos com automação: `apps/site/src/games.ts` (um jogo novo = uma entrada nova).
- Versão e arquivos da última release, lidos da API do GitHub no build.
- Não existem e não devem ser inventados: depoimentos, número de usuários ou downloads, avaliações, imprensa,
  capturas de outros jogos além do PokéIdle, vídeo.

## Product Principles

1. Verdade antes de brilho: cada frase do site tem respaldo no README.
2. O download certo em um clique; todas as outras opções a um clique de distância.
3. Privacidade é parte do produto, não letra miúda: nada é coletado sem permissão.
4. A comunidade é o próximo passo natural depois do download.

## Accessibility & Inclusion

Um único `h1` por página, hierarquia de títulos em ordem, texto alternativo nas capturas, foco visível, navegação por
teclado nas abas de download, contraste AA, movimento reduzido respeitado e nenhuma rolagem lateral em 360 px.
