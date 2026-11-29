<p align="center"><img src="apps/desktop/build/icons/256x256.png" width="112" alt="Tavern" /></p>

<h1 align="center">Tavern</h1>

<p align="center">
  Central desktop dos seus jogos de navegador e idle: várias contas lado a lado, cada uma com o próprio login,
  e automação opcional para o PokéIdle.
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licença: GPL-3.0-or-later" src="https://img.shields.io/badge/licen%C3%A7a-GPL--3.0--or--later-blue" /></a>
  <img alt="Windows, macOS e Linux" src="https://img.shields.io/badge/plataformas-Windows%20%7C%20macOS%20%7C%20Linux-informational" />
  <img alt="Português, English, Español" src="https://img.shields.io/badge/idiomas-pt%20%7C%20en%20%7C%20es-success" />
  <img alt="Gratuito" src="https://img.shields.io/badge/pre%C3%A7o-gratuito-brightgreen" />
</p>

<p align="center">
  <a href="https://tavern.adryanfreitas.dev"><b>Site</b></a> ·
  <a href="https://discord.gg/JN5jzrEEMe"><b>Discord</b></a> ·
  <a href="https://github.com/adryansf/tavern/releases"><b>Releases</b></a>
</p>

<p align="center"><img src="docs/images/contas.png" alt="Painel de contas do Tavern com quatro contas do PokéIdle" width="900" /></p>

O Tavern roda no seu computador e junta num só lugar os jogos de navegador que você joga. O primeiro jogo com
automação é o **PokéIdle**, e qualquer outro jogo de navegador pode ser adicionado pelo endereço. Contas, senhas e dados
do jogo ficam só na sua máquina, protegidos por um cofre com senha mestra.

O app é **gratuito**, sem plano pago nem recurso bloqueado, e é **software livre** (GPL-3.0).

> As imagens desta página usam o modo de demonstração do app, com contas e dados fictícios.

## Recursos

### Várias contas, lado a lado

<img src="docs/images/navegador.png" alt="Navegador com quatro contas lado a lado" width="900" />

- Até **4 contas** do PokéIdle com perfis isolados, em grade 2×2, colunas, linhas ou foco.
- Cada conta escolhe como se conecta:
  - **Navegador:** o jogo de verdade, numa janela embutida. A automação pausa sozinha quando você interage.
  - **Conexão direta:** fala com o jogo sem abrir janela, usando poucos MB por conta.
- Login pelo próprio jogo, sem copiar tokens à mão.
- Zoom, som e janela destacável por conta.

### Automação do PokéIdle (opcional)

Hunt, captura, loja, rotinas, coleção, passe de batalha e PVP. A automação começa **sempre desligada** e só age depois
que você a ativa em cada conta.

| Mapa e melhores hunts | PVP |
|---|---|
| <img src="docs/images/mapa.png" alt="Mapa com as melhores hunts para o Pokémon da conta" /> | <img src="docs/images/pvp.png" alt="Painel de PVP com rank e fila de cada conta" /> |
| **Mercado (análise e sniper)** | **Coleção** |
| <img src="docs/images/mercado.png" alt="Mercado com menor preço, média de 7 dias e desconto" /> | <img src="docs/images/colecao.png" alt="Critérios da coleção automática" /> |

### Outros jogos de navegador

Adicione qualquer jogo pelo endereço (ex.: `https://lolidle.com/jogar`). Ele entra no seletor de jogos com o ícone do
site e ganha o mesmo painel de até 4 contas lado a lado, cada uma com sessão própria. Esses jogos não têm automação.

### Notificações

Alertas de capturas raras, compras, quedas de conexão e relatório diário no **Discord** e no **Telegram**.

## Privacidade e segurança

- **Cofre criptografado:** a senha mestra passa por Argon2id e protege tokens, webhook e bot do Telegram
  (XChaCha20-Poly1305). Dá para lembrar a chave no cofre do sistema (DPAPI, Keychain ou libsecret).
- **Seus dados ficam com você:** contas, inventários e configurações não saem do computador.
- **Telemetria opcional:** estatísticas de uso (PostHog) e relatórios de erros (Sentry) ficam desligados até você
  clicar em **Permitir**. Nenhum dado do jogo é enviado.

Detalhes no [Aviso de Privacidade](docs/PRIVACY.md) e nos [Termos de Uso](docs/TERMS.md).

## Instalação

Baixe o instalador da sua plataforma no [site](https://tavern.adryanfreitas.dev) ou na página de **Releases** do repositório (dúvidas e novidades no [Discord](https://discord.gg/JN5jzrEEMe)):

| Sistema | Arquivo |
|---|---|
| Windows 10+ (x64 e ARM64) | instalador `.exe` |
| macOS 12+ (Apple Silicon e Intel) | `.dmg` |
| Linux (x64 e ARM64) | `.AppImage`, `.deb` ou `.tar.gz` |

Enquanto os instaladores não forem assinados, o Windows e o macOS mostram um aviso na primeira abertura:

- **Windows (SmartScreen):** clique em **Mais informações** → **Executar assim mesmo**.
- **macOS (Gatekeeper):** abra pelo Finder com **Control + clique → Abrir**, ou libere em **Ajustes do Sistema → Privacidade e Segurança**.

Os dados do app ficam na pasta de dados do usuário: `%APPDATA%\Tavern`, `~/Library/Application Support/Tavern` ou
`~/.config/Tavern`.

## Releases

Para quem mantém o projeto: o procedimento de versionamento, pré-releases, segredos e reversão está em
[docs/RELEASING.md](docs/RELEASING.md).

## Idiomas

Português, inglês e espanhol, com um idioma só para tudo: interface, nomes dos itens, erros, notificações, bandeja e
menus. Na primeira abertura o app segue o idioma do sistema; depois vale a escolha em Configurações → Idioma.

## Desenvolvimento

Requisitos: Node 24+ e pnpm 10+.

```bash
pnpm install
pnpm test               # testes (vitest)
pnpm typecheck          # TypeScript em todos os pacotes

pnpm dev:ui             # só a interface, no navegador, com dados fictícios e hot reload
pnpm dev:desktop        # app desktop
pnpm build:desktop      # instaladores da plataforma atual em apps/desktop/release
```

```
packages/core   base genérica: router, hub de streams, cofre, SQLite, rede, contrato do modo navegador
packages/host   monta o runtime (cofre + jogos + rotas) dentro do app desktop
games/pokeidle  lógica do PokéIdle
apps/ui         interface React
apps/desktop    app Electron (janela, bandeja, modo navegador, processo do core)
docs/           arquitetura, i18n, telemetria, privacidade e termos
```

### Instaladores

| Sistema | Comando | Saída |
|---|---|---|
| macOS | `pnpm --filter @tavern/desktop dist:mac` | `.dmg` e `.zip` |
| Windows | `pnpm --filter @tavern/desktop dist:win` | instalador `.exe` (NSIS) |
| Linux | `pnpm --filter @tavern/desktop dist:linux` | `.AppImage`, `.deb` e `.tar.gz` |

Cada sistema empacota melhor na própria plataforma (o `.dmg` só sai no macOS). Merges na `main` (fora de `docs/`,
`README.md`, `LICENSE` e `.github/`) disparam o versionamento e a publicação automaticamente via
`.github/workflows/version.yml` → `.github/workflows/release.yml` (que também pode ser acionado por tags `v*`). A
assinatura é opcional e vem dos segredos do repositório (veja o cabeçalho de `apps/desktop/electron-builder.yml`).

### Telemetria nos builds

As chaves do PostHog e do Sentry vêm dos *secrets* do repositório no CI, ou do `.env.local` (modelo em
`.env.example`) em builds locais. Sem as chaves, as opções ficam indisponíveis no app. Passo a passo em
[docs/TELEMETRY_SETUP.md](docs/TELEMETRY_SETUP.md).

### Ícones e marca

A marca fica em `apps/desktop/scripts/brand.mjs`, a fonte única. Para gerar todos os ícones e imagens dos
instaladores a partir dela:

```bash
pnpm --filter @tavern/desktop icons
```

### Mais documentação

- [Arquitetura](docs/ARCHITECTURE.md)
- [Como escrever textos traduzidos](docs/i18n.md)

## Licença

Copyright © 2026 Adryan Freitas.

O Tavern é software livre: você pode redistribuí-lo e modificá-lo nos termos da
[GNU General Public License](LICENSE), versão 3 ou (a seu critério) qualquer versão posterior. Ele é distribuído na
esperança de ser útil, mas **sem nenhuma garantia**, nem mesmo a garantia implícita de comerciabilidade ou de
adequação a uma finalidade específica.

Os pacotes de terceiros embutidos no app mantêm as próprias licenças (MIT, Apache-2.0 e ISC). O build gera
`THIRD_PARTY_NOTICES.txt` com os avisos de cada um, distribuído junto com o instalador.

O Tavern é um projeto independente. Ele não é afiliado, patrocinado nem endossado pelo PokéIdle, pela Nintendo,
pela The Pokémon Company, pela Game Freak ou pelos desenvolvedores de outros jogos compatíveis. Nomes, marcas, imagens
e dados desses jogos pertencem aos seus titulares e não são cobertos pela licença deste repositório. Use o app
respeitando as regras de cada jogo.
