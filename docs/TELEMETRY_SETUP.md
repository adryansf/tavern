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
3. No PostHog (Activity / Live events), do app devem chegar só `tavern_app_opened` e `tavern_app_active`, sem `$ip`.
   O site (`apps/site`) usa o mesmo projeto: os eventos dele (`$pageview`, `download_clicked`, `discord_clicked`,
   `github_clicked`, `support_clicked`, `language_switched`) têm `$host` igual a `tavern.adryanfreitas.dev` e seguem
   o [aviso de privacidade do site](PRIVACY_SITE.md).
4. Para testar o Sentry, force um erro em desenvolvimento; o evento deve chegar sem mensagem, sem breadcrumbs, com os
   caminhos reduzidos aos dois últimos segmentos e sem IP.

## Rastreamento legível sem source maps

O build de produção minifica só espaços e sintaxe e mantém os nomes de funções e classes (`keepNames`). Assim os erros
no Sentry mostram nomes de função reais sem precisar enviar source maps (o que exigiria um token secreto no CI).

## Downloads

O app não informa downloads ao PostHog. Use o contador do distribuidor dos instaladores: no GitHub Releases, cada
asset tem `download_count` na API de releases. Esse número conta transferências do arquivo, não instalações ou
pessoas únicas; compare-o com os eventos `tavern_app_active` para estimar quantos downloads viraram uso real.

## Dados enviados

PostHog recebe apenas um ID aleatório de instalação, os nomes de eventos permitidos, versão do aplicativo, plataforma,
arquitetura, horário e metadados técnicos do SDK. GeoIP, perfis pessoais, autocaptura e gravação de sessão estão
desligados.

Sentry recebe classe e rastreamento técnico de erros, versão, plataforma, metadados do SDK e o ID aleatório, depois de
remover mensagens, dados de requisição, breadcrumbs, valores locais e caminhos absolutos. Gravação de sessão, capturas
de tela, minidumps e tracing estão desligados.

Não acrescente nick, conteúdo do jogo, dados de conta, tokens, e-mail ou outros dados pessoais às propriedades de
analytics ou mensagens de erro.
