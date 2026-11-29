# Releases

O Tavern é publicado em [GitHub Releases](https://github.com/adryansf/tavern/releases). A versão do aplicativo é a
de `apps/desktop/package.json`; a tag tem sempre o formato `vX.Y.Z` e precisa corresponder exatamente a ela.

## Criar uma release

### Automático a cada merge na `main`

Todo push ou merge na `main` que altere código ou empacotamento do app dispara o workflow **Version** (`.github/workflows/version.yml`), usando a lógica de `.github/scripts/release-version.mjs`:

1. **Cálculo da versão (Conventional Commits):** analisa os commits desde a última tag `v*` e aplica o maior incremento encontrado:
   - `BREAKING CHANGE:` no corpo ou `!:` no cabeçalho (ex.: `feat!:`, `fix(core)!:`) → **major**
   - `feat:` ou `feat(escopo):` (inclusive no título de PR em *merge commit*) → **minor**
   - `fix:`, `chore:`, `refactor:` ou demais mensagens → **patch**
2. **Quando não gera release:**
   - Alterações somente em `docs/`, `README.md`, `LICENSE`, `.github/`, `tools/` e `apps/site/` são ignoradas.
   - Commits com `[skip release]` (ou `[release skip]`) no commit de topo — ou em todos os commits do merge — não publicam release.
   - O próprio commit de release (`chore(release): vX.Y.Z`) ou um `HEAD` já tagueado nunca disparam outra execução em loop.
3. **Validação e publicação:** antes de alterar a versão, o workflow roda `pnpm typecheck` e `pnpm test`. Estando verde, atualiza a versão, cria o commit `chore(release): vX.Y.Z` e a tag anotada, faz o push atômico (`--atomic`) na `main` e chama o workflow `Release`.

### Disparo manual

Para forçar uma versão específica ou publicar uma pré-release, acesse **Actions → Version → Run workflow** com a branch **main** selecionada e informe:

- `auto` (padrão) — usa o cálculo por Conventional Commits;
- `patch`, `minor` ou `major` — força o incremento correspondente;
- uma versão SemVer explícita, como `1.4.0` ou `1.4.0-beta.1`.

### O que o workflow `Release` faz

1. Confere se a tag bate com `apps/desktop/package.json` e roda novamente `pnpm typecheck` e `pnpm test`.
2. Compila macOS, Windows e Linux em paralelo, cria a GitHub Release como rascunho, envia todos os assets (instaladores, `latest*.yml` e `*.blockmap`) e só então a publica (os clientes nunca veem uma release incompleta).
3. Confira a página da release e baixe ao menos um artefato de cada plataforma antes de divulgá-la.

O `GITHUB_TOKEN` não inicia outro workflow quando ele próprio envia uma tag. Por isso o workflow `Version` invoca o
workflow reutilizável `Release` diretamente; criar a tag manualmente continua acionando `Release` pelo gatilho `v*`.
Há apenas um job que cria/publica a release, depois dos três builds, portanto os jobs da matriz não disputam a mesma
release.

Para uma pré-release, informe uma versão SemVer com sufixo, por exemplo `1.4.0-beta.1`. A tag será
`v1.4.0-beta.1` e a GitHub Release será marcada como **prerelease**. Só são aceitos os sufixos
`-alpha`, `-alpha.N`, `-beta` e `-beta.N`: o electron-updater trata qualquer outro identificador (como `-rc`) como um
canal personalizado, e esses clientes nunca voltariam ao canal estável. Não publique o rascunho manualmente antes
do fim do workflow: o electron-updater ignora releases em rascunho.

Pré-releases nunca são marcadas como **Latest**. Uma release estável só vira **Latest** se for a maior versão SemVer
estável já publicada; reexecutar `Release` à mão para uma tag mais antiga não a promove acima da mais nova.
O `Version` envia a `main` e a tag de forma atômica (`git push --atomic`): se um dos dois for rejeitado, nenhum é criado.

## Segredos e assinatura

Os builds de release recebem estes segredos do repositório:

- `POSTHOG_PROJECT_KEY`, `POSTHOG_HOST` e `SENTRY_DSN` configuram a telemetria opcional embutida no app.
- `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` e `APPLE_TEAM_ID` assinam/notarizam o
  macOS quando presentes.
- `WIN_CSC_LINK` e `WIN_CSC_KEY_PASSWORD` assinam o Windows quando presentes.

Os segredos de assinatura são opcionais. Sem certificado Apple, o macOS gera um app sem assinatura; ele pode ser
baixado, mas o auto-update no macOS requer um app assinado e não funcionará de forma confiável. O instalador Windows e
o AppImage Linux continuam atualizáveis sem assinatura (embora o Windows possa exibir o aviso de reputação).

O `publish` de `electron-builder.yml` é necessário mesmo nos builds locais: ele faz o electron-builder incluir
`resources/app-update.yml` no aplicativo. Os scripts locais `dist:*` usam `--publish never`, portanto não publicam
nada acidentalmente.

## Reverter uma publicação

Se a release não deve mais ser oferecida, marque-a como rascunho ou exclua-a na página de GitHub Releases; em seguida,
remova a tag somente se ela também não puder mais identificar aquele commit. Isso impede novas instalações/atualizações
de encontrarem a versão, mas não desfaz instalações já concluídas. Para corrigir uma release publicada, prefira lançar
uma versão maior; não substitua silenciosamente os arquivos de uma versão que usuários já podem ter instalado.
