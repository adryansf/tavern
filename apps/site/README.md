# Tavern site

Site estático (TanStack Start, pré-renderizado) de https://tavern.adryanfreitas.dev.

O projeto fica fora do workspace pnpm da raiz (`!apps/site`) e tem o próprio `pnpm-lock.yaml`,
então mudar dependências do site nunca mexe no lockfile da raiz.

## Rodar localmente

```sh
pnpm --dir apps/site install
pnpm --dir apps/site dev          # servidor de desenvolvimento
pnpm --dir apps/site build        # gen (dados, sitemap, imagens OG) + vite build
pnpm --dir apps/site typecheck
pnpm --dir apps/site test
```

Para ver o resultado do build, sirva a pasta `SITE_OUT` com qualquer servidor estático
(por exemplo, `npx serve apps/site/dist/client`).

- `SITE_OUT` = `apps/site/dist/client` (a pasta publicada; contém `index.html`, `en/index.html`, `404.html`, `CNAME`, `sitemap.xml`, `robots.txt`, `site.webmanifest` e as imagens de prévia `og-<lang>.png` e `og/<página>-<lang>.png`).
- O build lê `docs/PRIVACY.md`, `docs/TERMS.md`, `docs/PRIVACY_SITE*.md`, `docs/images/**`, `apps/desktop/scripts/brand.mjs` e `apps/desktop/build/icons/**`.
- O passo `gen` consulta a API do GitHub (última release); sem rede, os dados ficam nulos e o site degrada.

## Variáveis de ambiente (build)

| Variável | Uso |
|---|---|
| `GITHUB_TOKEN` | Opcional. Evita o limite de requisições da API do GitHub no `gen`. |
| `VITE_POSTHOG_SITE_KEY` | Chave do projeto PostHog (o mesmo projeto do app). Vazia = sem estatísticas. |
| `VITE_POSTHOG_HOST` | Host do PostHog (US). |

No CI, as duas últimas vêm dos segredos do repositório `POSTHOG_PROJECT_KEY` e `POSTHOG_HOST`, os mesmos do app.

## Deploy

O workflow `.github/workflows/site.yml` publica no GitHub Pages. Ele roda:

1. a cada push na `main` que mude arquivos do site (`apps/site/**`, `docs/PRIVACY*.md`, `docs/TERMS.md`, `docs/images/**`, `apps/desktop/scripts/brand.mjs`, `apps/desktop/build/icons/**`);
2. depois de cada release estável: o `release.yml` dispara `gh workflow run site.yml --ref main` (pré-releases não disparam), para atualizar os links de download;
3. manualmente: Actions > Site > Run workflow.

O `ci.yml` também instala, checa tipos, testa e gera o site em todo PR (sem chave do PostHog).

## Antes de mergear na main

Mergear na `main` publica o site imediatamente. Faça antes do merge:

- [ ] **Privacidade:** revise `docs/PRIVACY_SITE.md` e `docs/PRIVACY_SITE.en.md` (autor).
- [ ] **GitHub Pages:** Settings > Pages > Source = "GitHub Actions".
- [ ] **Domínio:** em Settings > Pages, definir o custom domain `tavern.adryanfreitas.dev` (e, depois do DNS, marcar "Enforce HTTPS").
- [ ] **Mensagem do merge commit com `[skip release]`** (veja `docs/RELEASING.md`, linha 18). Este primeiro merge mexe em arquivos da raiz (`.gitignore`, `pnpm-workspace.yaml`, `vitest.config.ts`) que, sem isso, publicariam uma versão do app sem mudanças.

## Demais passos manuais (uma vez)

- [ ] **DNS:** registro `CNAME` de `tavern` para `adryansf.github.io`.
- [ ] **PostHog:** o site usa o **mesmo projeto do app** (região US, "Discard client IP data" ligado, retenção de 1 ano, já configurados conforme `docs/TELEMETRY_SETUP.md`). Os eventos do site se distinguem pelo nome (`$pageview`, `download_clicked`…) e pelo `$host`. Não há nada a cadastrar: o `site.yml` lê os segredos `POSTHOG_PROJECT_KEY` e `POSTHOG_HOST`, os mesmos do build do app.
- [ ] **Google Search Console:** criar uma propriedade de domínio, verificar por registro DNS TXT e enviar o sitemap https://tavern.adryanfreitas.dev/sitemap.xml.
- [ ] **Discord:** depois do primeiro deploy, rode `node tools/discord/setup.mjs --atualizar-mensagens` para atualizar a mensagem de boas-vindas com o link do site.
