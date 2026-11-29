# Aviso de Privacidade do Tavern

**Versão:** 1.2 · **Atualizado em:** 29 de novembro de 2026

Este aviso explica o tratamento de dados feito pelo aplicativo desktop Tavern quando a pessoa habilita, de forma separada, estatísticas de uso ou relatórios de erros, e o que a verificação de atualizações envia.

## Controlador e contato

O controlador dos dados é **Adryan Freitas**, pessoa física, contato: [contato@adryanfreitas.dev](mailto:contato@adryanfreitas.dev).

Como agente de tratamento de pequeno porte, o controlador está dispensado de indicar um encarregado (Resolução CD/ANPD nº 2/2022, art. 11). O endereço acima é o canal de comunicação com titulares e com a ANPD.

## Público

O Tavern é destinado a **maiores de 18 anos**. Ele não é direcionado a crianças ou adolescentes, e as opções de coleta descritas aqui não devem ser ativadas por menores de 18 anos.

## O que fica no computador

Tokens e credenciais das contas de jogos, dados de inventário, configurações, preferências e banco local do Tavern ficam no computador da pessoa. Esses dados não são enviados ao PostHog ou ao Sentry por esta funcionalidade de telemetria. O Tavern pode se conectar aos serviços de jogos e aos canais de notificação que a própria pessoa configurar; essas conexões são distintas da telemetria descrita aqui.

No banco local, tokens, identificadores de dispositivo e segredos de notificação ficam cifrados com a senha-mestra. As páginas de jogo abertas dentro do app (contas no modo navegador e jogos adicionados pelo endereço) guardam login, cookies e armazenamento local no perfil de navegador do Tavern, como um navegador comum faria: os cookies são cifrados com a chave do sistema operacional, mas o armazenamento local de cada site (onde, por exemplo, o PokéIdle mantém a sessão) não passa pela senha-mestra. Quem tiver acesso à pasta de dados do Tavern nesta conta do computador consegue ler esse conteúdo.

## Verificação de atualizações

O app instalado procura versões novas nas [páginas de versões do Tavern no GitHub](https://github.com/adryansf/tavern/releases): pouco depois de abrir, depois a cada 6 horas e quando a pessoa clica em **Verificar atualizações**. Quando há versão nova, ela é baixada do servidor de arquivos do GitHub e instalada ao reiniciar o app. A finalidade é entregar correções e versões novas. Isto não é telemetria e não depende das opções de coleta abaixo.

Esses pedidos vão para o **GitHub, Inc.** (github.com e os endereços de download dele) e levam, como qualquer acesso a um site:

- o endereço IP da conexão;
- o *user agent* do aplicativo, que informa a versão do Tavern, do Electron e o sistema operacional;
- a versão procurada e o arquivo baixado (fazem parte do endereço pedido).

Não vão junto identificador da instalação, contas, nick, credenciais nem dados do jogo, e o Tavern não usa token ou login do GitHub. O tratamento desses dados de conexão pelo GitHub segue a [declaração de privacidade do GitHub](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

A verificação automática pode ser desligada em **Configurações → Atualizações**; o app então só procura quando a pessoa pede. Na mesma tela fica a opção **Receber versões beta** (desligada por padrão). Em instalações que não se atualizam sozinhas (Linux .deb e .tar.gz, macOS sem assinatura), o app só avisa que há versão nova e abre a página da versão no navegador do sistema. A versão de desenvolvimento (não instalada) não faz nenhuma verificação.

## Coleta opcional

As duas opções ficam desligadas por padrão. Na primeira abertura, o Tavern mostra um convite que descreve cada envio (o que é enviado, para onde e por quanto tempo) com duas respostas de mesmo destaque: **Agora não** e **Permitir**, que ativa os envios descritos. O convite também leva a este aviso. A escolha (inclusive a recusa) é registrada e o convite não volta. As opções podem ser habilitadas separadamente em **Configurações → Privacidade e dados de uso** e revogadas no mesmo lugar. Recusar ou revogar não reduz os recursos disponíveis no Tavern. Sem uma chave de projeto configurada no build, a opção correspondente fica indisponível e nenhum evento é enviado.

### Estatísticas de uso — PostHog

Se habilitadas, são enviados apenas os eventos `tavern_app_opened` e `tavern_app_active`, com:

- identificador aleatório da instalação, criado localmente;
- data e hora do evento;
- versão do Tavern;
- plataforma e arquitetura do sistema operacional;
- metadados técnicos do SDK usado para enviar os eventos.

O evento de atividade é limitado a um envio por período de 24 horas. A integração desativa a geolocalização por IP, não usa gravação de sessão, reprodução de sessão, autocaptura de interface, captura automática de erros ou perfil pessoal do PostHog.

### Relatórios de erros — Sentry

Se habilitados, podem ser enviados erros não tratados para diagnóstico, incluindo classe do erro, rastreamento técnico de arquivos/linhas, versão do Tavern, plataforma e metadados técnicos do SDK. O aplicativo remove mensagens de erro, URLs, requisições, breadcrumbs, valores de variáveis, contexto de código-fonte, capturas de tela e dados de conta. A coleta de IP, cookies, cabeçalhos, corpos HTTP, parâmetros de URL e variáveis locais pelo SDK fica desativada. Minidumps nativos, gravação/reprodução de sessão e rastreamento de desempenho também ficam desativados.

Um identificador aleatório da instalação acompanha os relatórios para permitir localizar e atender pedidos de acesso ou exclusão. Ele não contém nome ou e-mail.

## Finalidades e base legal

As finalidades são medir instalações ativas e uso geral do aplicativo, planejar melhorias e identificar falhas técnicas. A coleta opcional é baseada no consentimento da pessoa, manifestado ao ativar cada opção nas configurações. As escolhas e as datas de concessão/revogação são registradas localmente. A escolha pode ser alterada a qualquer momento; a revogação impede novos envios. Um evento que já tenha sido transmitido pode continuar em processamento pelo provedor.

## Destinatários e transferência internacional

Os eventos são recebidos por dois operadores: **PostHog, Inc.** (estatísticas de uso) e **Functional Software, Inc. — Sentry** (relatórios de erros). Os dois projetos do Tavern ficam hospedados nos **Estados Unidos**, portanto os dados são transferidos para fora do Brasil. A transferência se baseia no consentimento específico e em destaque da pessoa, dado ao ativar cada opção (LGPD, art. 33, VIII), e é também amparada pelos termos de tratamento de dados (DPA) desses provedores. O endereço exato de destino aparece na tela de privacidade.

Os dois projetos estão configurados para **descartar o endereço IP**: ele chega ao provedor como parte da conexão de rede, mas não é armazenado junto com os eventos. Consulte também a [privacidade do PostHog](https://posthog.com/privacy) e a [privacidade do Sentry](https://sentry.io/privacy/).

## Retenção

- **Estatísticas de uso (PostHog):** até **1 ano** a partir do evento, depois apagadas pelo provedor.
- **Relatórios de erros (Sentry):** até **30 dias** a partir do envio, depois apagados pelo provedor.
- **No computador:** o identificador aleatório e o registro das escolhas (com as datas de concessão e revogação) ficam na pasta de dados do Tavern até a desinstalação com remoção dos dados ou até a pessoa apagá-los.

Se os prazos mudarem (por exemplo, por mudança de plano nos provedores), este aviso será atualizado antes.

## Direitos e solicitações

Para exercer direitos previstos na LGPD — incluindo confirmação, acesso, correção, informação, anonimização ou eliminação, conforme aplicável — ou revogar uma autorização, escreva para [contato@adryanfreitas.dev](mailto:contato@adryanfreitas.dev). Inclua o ID de referência exibido na tela de privacidade, se houver. O responsável poderá solicitar informações adicionais razoáveis para localizar os eventos. Também é possível desativar a coleta no próprio Tavern.

## Termos relacionados à telemetria

A telemetria é facultativa e não é condição para usar o Tavern. O aplicativo não envia credenciais nem dados do jogo por essa funcionalidade. Os dados de erro e uso podem ser incompletos, atrasados ou não enviados quando o dispositivo estiver sem conexão. O Tavern não garante que esses dados estarão disponíveis continuamente.

Este aviso não substitui os termos ou políticas dos jogos, do PostHog ou do Sentry. O Tavern é um aplicativo independente; cabe à pessoa respeitar os termos e limites dos serviços de jogos que utilizar.
