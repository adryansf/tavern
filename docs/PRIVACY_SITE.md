# Aviso de Privacidade do site do Tavern

**Versão:** 1.1 · **Atualizado em:** 30 de novembro de 2026

Este aviso explica o tratamento de dados feito pelo site do Tavern (tavern.adryanfreitas.dev). O aplicativo desktop tem um aviso próprio: o [Aviso de Privacidade do app](PRIVACY.md).

Em resumo: o site não usa cookies, as estatísticas ficam **desligadas** até você clicar em **Permitir**, e o site funciona do mesmo jeito se você não permitir.

## Controlador e contato

O controlador dos dados é **Adryan Freitas**, pessoa física, contato: [contato@adryanfreitas.dev](mailto:contato@adryanfreitas.dev).

Como agente de tratamento de pequeno porte, o controlador está dispensado de indicar um encarregado (Resolução CD/ANPD nº 2/2022, art. 11). O endereço acima é o canal de comunicação com titulares e com a ANPD.

## Público

O site é aberto a qualquer pessoa, mas o aplicativo Tavern é destinado a **maiores de 18 anos**. As estatísticas descritas abaixo não devem ser permitidas por menores de 18 anos.

## O que o site trata

### 1. Acesso às páginas (hospedagem)

O site é hospedado no **GitHub Pages**, do **GitHub, Inc.** Como em qualquer site, ao abrir uma página o seu navegador se conecta aos servidores do GitHub, que registram o endereço IP e dados técnicos da conexão (como o navegador e a página pedida) para entregar o site e protegê-lo contra abusos. Esse registro é feito pelo GitHub como hospedeiro, acontece em todo acesso e não depende da sua escolha sobre as estatísticas. O tratamento desses dados pelo GitHub segue a [declaração de privacidade do GitHub](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

O site não carrega fontes, scripts, imagens ou vídeos de outros serviços: tudo vem do próprio site.

### 2. Estatísticas opcionais (PostHog)

As estatísticas ficam **desligadas por padrão**. Na primeira visita, o site mostra um aviso com dois botões de mesmo destaque: **Agora não** e **Permitir**. Só depois de **Permitir** o site baixa o código do PostHog e começa a enviar eventos; antes disso, o código do PostHog nem é baixado e nada é enviado. Fechar o aviso sem escolher conta como **Agora não** nesta página; o aviso volta na próxima página até você escolher.

Se você permitir, são enviados apenas estes eventos, com estas propriedades:

| Evento | Quando | Propriedades |
| --- | --- | --- |
| `$pageview` | ao abrir uma página | `lang` (idioma da página) |
| `$pageleave` | ao sair da página (fechar, recarregar ou ir para outro endereço) | tempo passado na página e quanto dela foi rolado (em pixels e em porcentagem) |
| `download_clicked` | ao clicar num instalador | `os`, `arch`, `format`, `version`, `detected` (se o sistema foi detectado automaticamente) |
| `discord_clicked` | ao clicar num link do Discord | `location` (parte da página: cabeçalho, início da página (hero), jogos, comunidade, rodapé) |
| `github_clicked` | ao clicar num link do GitHub | `location` |
| `support_clicked` | ao clicar num link de apoio | `platform` (`kofi`, `livepix_unico` ou `livepix_mensal`) |
| `language_switched` | ao trocar o idioma | `to` (idioma escolhido) |

Junto com cada evento, o SDK do PostHog envia metadados técnicos: o endereço da página (URL, domínio e caminho) e, ao abrir uma página, o título dela; a página de origem (*referrer*); os parâmetros UTM do link que trouxe você ao site; o *user agent* do navegador (de onde saem o tipo de navegador, de sistema operacional e de dispositivo); o idioma do navegador; e o tamanho da tela e da janela. Ele também envia identificadores aleatórios (de visitante, de sessão, de janela e de visualização de página) criados quando as estatísticas começam, depois de **Permitir**; eles existem só enquanto a página está aberta, não são guardados e somem ao fechar ou recarregar a página. Se a mesma página aberta registrar uma nova visualização (navegação sem recarregar), o evento leva também o caminho da visualização anterior, o tempo passado nela e quanto dela foi rolado. O fuso horário do navegador não é enviado.

O que **não** acontece:

- nenhum identificador é guardado entre visitas: o PostHog não deixa nada guardado no seu navegador (os dados ficam só na memória da página aberta), então cada visita é independente;
- não há perfis de pessoa, gravação de sessão nem captura automática de cliques ou textos (*autocapture*);
- o endereço IP é descartado pelo projeto no PostHog e a geolocalização por IP fica desligada, então não há país nem cidade.

Se o seu navegador envia o sinal **Global Privacy Control**, o site trata isso como recusa: o aviso não aparece e nada é enviado.

## Finalidades e base legal

As estatísticas servem para entender de onde vêm as visitas, se as páginas são lidas (tempo e rolagem) e quais downloads e links interessam, e assim melhorar o site e o Tavern. A base legal é o **consentimento** (LGPD, art. 7º, I), dado ao clicar em **Permitir**.

Você pode retirar o consentimento a qualquer momento, de forma tão fácil quanto deu: use o link **Preferências de privacidade** no rodapé de qualquer página e escolha **Agora não**. A partir daí, nada mais é enviado. Um evento que já tenha sido enviado pode continuar em processamento pelo provedor até o fim da retenção.

O site volta a perguntar 12 meses depois da sua escolha ou se este aviso mudar o que é coletado.

## Destinatários e transferência internacional

As estatísticas são recebidas pela **PostHog, Inc.**, como operadora, num projeto hospedado nos **Estados Unidos**; portanto os dados são transferidos para fora do Brasil. A transferência se baseia no seu consentimento específico e em destaque (LGPD, art. 33, VIII) e é também amparada pelos termos de tratamento de dados (DPA) do PostHog. Consulte também a [privacidade do PostHog](https://posthog.com/privacy).

## Retenção

- **Estatísticas (PostHog):** até **1 ano** a partir do evento, depois apagadas pelo provedor.
- **No seu navegador:** a sua escolha fica guardada até você limpar os dados do site (veja a tabela abaixo).

## Cookies e armazenamento local

O site **não usa cookies**. Ele guarda apenas dois itens no armazenamento local (`localStorage`) do seu navegador, que nunca são enviados a ninguém:

| Item | Para quê | Duração |
| --- | --- | --- |
| `tavern-site:consent` | lembrar a sua escolha sobre as estatísticas (escolha, data e versão deste aviso); também serve de registro local da escolha | até você limpar os dados do site; a escolha vale por 12 meses, depois o site pergunta de novo |
| `tavern-site:lang-banner` | lembrar que você fechou a faixa "View in English?" | até você limpar os dados do site |

Os dois são necessários para o site lembrar o que você decidiu. Se o seu navegador bloquear o armazenamento local, o site continua funcionando e apenas volta a perguntar.

## Links externos

Os links para Discord, GitHub, Ko-fi e LivePix são links comuns: o site não envia dados a esses serviços. Ao abri-los, você passa a usar serviços com políticas de privacidade próprias.

## Direitos e solicitações

Para exercer os direitos previstos na LGPD (art. 18) — como confirmação, acesso, correção, anonimização, eliminação ou informação sobre compartilhamento — escreva para [contato@adryanfreitas.dev](mailto:contato@adryanfreitas.dev). Como as estatísticas são anônimas e não guardam identificador entre visitas, em geral não é possível localizar os eventos de uma pessoa específica; mesmo assim, o pedido será respondido. Para parar o envio, basta usar **Preferências de privacidade** no rodapé.

## Mudanças neste aviso

Mudanças são publicadas nesta página, com nova versão e data no topo. Se uma mudança afetar o que é coletado, o site pede a sua escolha de novo.
