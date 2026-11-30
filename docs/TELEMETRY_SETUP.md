# Configurar PostHog e Sentry

O Tavern usa PostHog para estatísticas opcionais de uso e Sentry para relatórios opcionais de erros. Nada é enviado
antes da autorização da pessoa, e sem as chaves de projeto as duas opções ficam indisponíveis no app.

O [Aviso de Privacidade](PRIVACY.md) promete região **Estados Unidos**, **IP descartado** e retenção de **1 ano**
(PostHog) e **30 dias** (Sentry). As configurações abaixo são o que torna essas promessas verdadeiras: se alguma mudar,
atualize o aviso (e os textos de Configurações → Privacidade e do convite da primeira abertura) antes de distribuir.

## 1. PostHog

1. Crie a conta em <https://us.posthog.com/signup> e escolha a região **US** (a região não pode ser trocada depois).
2. Crie um projeto chamado `Tavern`.
3. Em **Project settings → General → IP data capture**, ligue **Discard client IP data**.
4. Confira em **Organization → Billing** que o plano é o gratuito (retenção de eventos de 1 ano). Num plano pago a
   retenção padrão é maior: ajuste-a para 1 ano ou atualize o aviso.
5. Copie a **Project API key** (`phc_…`, em Project settings → General). É um identificador público, feito para ir no
   aplicativo. **Não** use uma *personal API key* (`phx_…`).
6. O host de ingestão da região US é `https://us.i.posthog.com`.

## 2. Sentry

1. Crie a conta em <https://sentry.io/signup/> e escolha a região de dados **United States (US)**.
2. Crie um projeto da plataforma **Electron** chamado `tavern`.
3. Em **Settings → Security & Privacy** da organização (ou do projeto), ligue **Prevent Storing of IP Addresses**.
4. No plano gratuito (Developer) os erros ficam 30 dias. Num plano pago ficam 90 dias: atualize o aviso se mudar.
5. Copie o **DSN** (Project settings → Client Keys). Também é um identificador público; não use tokens de autenticação.

## 3. GitHub (builds de release)

As três chaves são configuradas como **secrets** do repositório:

```sh
gh secret set POSTHOG_PROJECT_KEY --body "phc_..."
gh secret set POSTHOG_HOST --body "https://us.i.posthog.com"
gh secret set SENTRY_DSN --body "https://...@o....ingest.us.sentry.io/..."
```

O workflow `Release` repassa esses segredos ao build. Segredo vazio = opção indisponível naquele instalador.

## 4. Builds locais

Copie `.env.example` para `.env.local` (fica fora do git) e preencha as mesmas três variáveis. O `build.mjs` lê esse
arquivo ao gerar o app.

## 5. Conferir

1. Gere um build com as chaves e abra o app com uma pasta de dados limpa: o convite de privacidade aparece.
2. Marque as duas opções e salve.
3. No PostHog (Activity / Live events), do app devem chegar só os eventos da tabela do [aviso](PRIVACY.md)
   (`tavern_app_opened`, `tavern_app_active`, `tavern_section_viewed`, `tavern_onboarding_closed`,
   `tavern_usage_summary`, `tavern_app_updated`, `tavern_session_ended`), sem `$ip`.
   O site (`apps/site`) usa o mesmo projeto: os eventos dele (`$pageview`, `$pageleave`, `download_clicked`,
   `discord_clicked`, `github_clicked`, `support_clicked`, `language_switched`) têm `$host` igual a
   `tavern.adryanfreitas.dev` e seguem o [aviso de privacidade do site](PRIVACY_SITE.md).
4. Para testar o Sentry, force um erro em desenvolvimento; o evento deve chegar sem mensagem, sem breadcrumbs, com os
   caminhos reduzidos aos dois últimos segmentos e sem IP.

## Rastreamento legível sem source maps

O build de produção minifica só espaços e sintaxe e mantém os nomes de funções e classes (`keepNames`). Assim os erros
no Sentry mostram nomes de função reais sem precisar enviar source maps (o que exigiria um token secreto no CI).

## Downloads

O app não informa downloads ao PostHog. O workflow `Downloads` (`.github/workflows/downloads.yml`, todo dia às 06:17
UTC ou manualmente em Actions) lê o `download_count` de cada instalador na API de releases do GitHub e envia ao mesmo
projeto um evento `github_release_downloads` por arquivo (`version`, `prerelease`, `asset`, `downloads`), sem dado
pessoal (`tools/analytics/release-downloads.mjs`; `DRY_RUN=1` só imprime). O contador é acumulado: no PostHog, use o
valor máximo de `downloads` por dia. Ele conta transferências do arquivo, não instalações ou pessoas únicas; compare-o
com os eventos `tavern_app_active` para estimar quantos downloads viraram uso real.

## Painéis sugeridos no PostHog

Nada disso exige código, só montar os insights (Product analytics → New insight):

- **Web Analytics** (menu lateral): visitas, origens, UTM, páginas, duração e rejeição do site. A duração e a rejeição
  dependem do `$pageleave`. Filtre por `$host = tavern.adryanfreitas.dev`.
- **Funil do site:** `$pageview` → `download_clicked`, separado por `$referring_domain` ou `utm_source`.
- **Instalações ativas:** Trends de `tavern_app_active`, contando *unique users* (cada ID de instalação), por semana,
  separado por `app_version` e `platform`.
- **Retenção:** Retention com `tavern_app_opened` como evento inicial e `tavern_app_active` como evento de retorno.
- **Ciclo de vida:** Lifecycle de `tavern_app_active` (novos, recorrentes, que voltaram, inativos).
- **Telas mais usadas:** Trends de `tavern_section_viewed` separado por `section`, contando *unique users*.
- **Guia inicial:** Trends de `tavern_onboarding_closed` separado por `step` (etapa 3 = concluiu).
- **Tamanho de uso:** Trends de `tavern_usage_summary` separado por `accounts` (e `browser_games`).
- **Adoção de versões:** Trends de `tavern_app_updated` separado por `previous_version` → `app_version`.
- **Duração das sessões:** Trends de `tavern_session_ended` separado por `duration`.

## Acrescentar um evento novo (LGPD)

1. Pergunte se ele é necessário para uma finalidade já descrita no aviso; prefira faixas a números exatos.
2. Acrescente-o à lista fechada em `apps/desktop/src/privacy-telemetry.ts` (`EVENT_PROPS` e, se vier da interface,
   `sanitizeUsageEvent`) e ao `apps/ui/src/lib/usage.ts`.
3. Atualize a tabela de [PRIVACY.md](PRIVACY.md), os textos do convite (`PrivacyPrompt.tsx`) e de Configurações →
   Privacidade (`SettingsView.tsx`), nos três idiomas.
4. Suba `CONSENT_VERSION` em `privacy-telemetry.ts`: quem tinha permitido é perguntado de novo. No site, o mesmo vale
   para `CONSENT_VERSION` em `apps/site/src/privacy/consent.ts` e para [PRIVACY_SITE.md](PRIVACY_SITE.md) (pt e en).

## Dados enviados

PostHog recebe apenas um ID aleatório de instalação, os nomes de eventos permitidos com as propriedades listadas no
aviso (telas, etapa do guia, faixas de contas e de duração, versão anterior), versão do aplicativo, plataforma,
arquitetura, horário e metadados técnicos do SDK. GeoIP, perfis pessoais, autocaptura e gravação de sessão estão
desligados.

Sentry recebe classe e rastreamento técnico de erros, versão, plataforma, metadados do SDK e o ID aleatório, depois de
remover mensagens, dados de requisição, breadcrumbs, valores locais e caminhos absolutos. Gravação de sessão, capturas
de tela, minidumps e tracing estão desligados.

Não acrescente nick, conteúdo do jogo, dados de conta, tokens, e-mail ou outros dados pessoais às propriedades de
analytics ou mensagens de erro.
