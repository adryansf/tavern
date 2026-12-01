# Visão geral e medidor de recursos — design

Data: 2026-11-30 · Branch: `adryansf/visao-geral`

## Intenção

Quem usa o Tavern roda vários jogos ao mesmo tempo: o PokéIdle (contas em conexão direta e/ou no Navegador) e jogos
adicionados pelo endereço (até 4 contas cada, no navegador). Hoje, para saber o que está rodando, é preciso trocar de
jogo e de tela; e o consumo de CPU/RAM fica escondido num modal por jogo, sem o total do app.

Queremos:

1. **Ver o consumo do app no computador o tempo todo**, sem abrir nada.
2. **Uma visão geral de tudo que está rodando**, de todos os jogos, conexão direta e navegador juntos: quantos jogos
   ativos, quantas contas/sessões em cada um, o estado de cada conta, e uma miniatura das telas de navegador, com
   atalho para ir até a conta.

## Objetivos

- Medidor fixo de CPU e RAM **do app inteiro** (todos os processos do Electron + núcleo), sempre visível no desktop.
- Tela "Visão geral", independente do jogo selecionado, listando todos os jogos com suas contas.
- Contagens claras: jogos ativos, contas abertas, contas que precisam de ação.
- Selos de contas ativas no seletor de jogos.
- Clicar numa conta/jogo na visão geral leva para o lugar certo (jogo selecionado + tela onde a conta aparece).

## Não objetivos

- Mosaico com as telas **ao vivo** de todos os jogos (descartado: abordagem C abaixo).
- Histórico/gráfico de consumo ao longo do tempo (pode vir depois; o medidor mostra o valor atual).
- Alertas/notificações novos (o app já tem notificações; a visão geral só mostra o estado).
- Mudar como as contas conectam, o Deck do PokéIdle ou o layout de 4 contas dos jogos adicionados.

## Antiobjetivos (falharia mesmo "funcionando")

- **A própria visão geral pesar na CPU.** Ela existe para acompanhar consumo; capturas de tela frequentes ou
  re-renderizações caras a cada amostra contradizem o propósito.
- Números que não batem com o monitor do sistema sem explicação (ex.: "total do app" que omite processos).
- Quebrar o modo web (UI aberta fora do desktop, sem `window.tavern`).

## Restrições (do código atual)

- **Coleta de recursos já existe** em `apps/desktop/src/main.ts` (`sampleResources`, a cada 2 s, via
  `app.getAppMetrics()`), publicada por IPC `resources:state` e lida na UI por `apps/ui/src/lib/resources.ts`
  (`useResourceSnapshot`). Hoje só soma núcleo + renderers de contas por jogo; processo principal, GPU, utilitários e o
  renderer da própria interface ficam de fora.
- **Contas de navegador são `WebContentsView` nativas** sobre a UI. Qualquer tela/overlay que as cubra precisa chamar
  `useHideDeckViews(true)` (`apps/ui/src/lib/deckOverlay.ts`), como o `ResourceMonitor` já faz.
- **Miniaturas:** o `BrowserHost` (PokéIdle) já gera `previewDataUrl` com `capturePage()` (JPEG 960px) ao esconder a
  view. O `TabsHost` (jogos adicionados) não gera nada.
- **Estado das contas diretas do PokéIdle** vem de `useAccountsMap()` (`status`: online, connecting, paused_manual,
  paused_cooldown, blocked, offline) — com os rótulos/cores de `StatusPill`.
- **Contas dos jogos adicionados** vêm de `window.tavern.browserGames.accounts(id)` (`OtherTabInfo`: nome, título,
  `loading`, `audible`, `muted`, `detached`). Não há "status" de jogo — só se a página está aberta/carregando.
- Navegação por hash (`apps/ui/src/lib/nav.ts`); jogo atual em `apps/ui/src/lib/games.ts` (`setCurrentGame`).
- i18n obrigatório pt/en/es via `msgs()` (veja `docs/i18n.md`).
- Modo web: sem `window.tavern` → sem medidor de recursos, sem jogos adicionados, sem miniaturas.

## Abordagens consideradas

- **A. Tela "Visão geral" do app + medidor fixo de CPU/RAM + selos no seletor** — **escolhida** pela pessoa.
  Entrega a visão geral de tudo, reaproveitando coleta de recursos, status e miniaturas existentes.
- **B. Só melhorar o que existe** (medidor fixo, selos, monitor de recursos com o app todo). Mais barato, mas sem
  visão geral de todos os jogos nem miniaturas: continua exigindo trocar de jogo.
- **C. Mosaico ao vivo de todas as telas.** Descartado: cada `WebContentsView` só existe num lugar por vez; mostrar
  todas ao vivo exige reescrever o Deck e custa CPU — o oposto do objetivo.

## Design

### 1. Coleta: total do app

Em `sampleResources` (`main.ts`), somar **todos** os processos de `app.getAppMetrics()` num campo novo do snapshot:

```ts
interface ResourceSnapshot {
  sampledAt: number;
  app: { cpuPercent: number; memoryMb: number };   // novo: soma de todos os processos do Electron
  games: ResourceGameUsage[];                        // como hoje
}
```

O núcleo (`core`) é processo filho do Electron e já aparece em `getAppMetrics()` (o código atual o encontra por pid);
garantir que entra na soma uma vez só. CPU é `percentCPUUsage` somado (pode passar de 100% em várias CPUs — mostrar
como o monitor do sistema mostra, sem normalizar; nota no tooltip). Memória: `workingSetSize`.

Também incluir jogos adicionados **sem contas abertas** com zero? Não: o snapshot continua só com quem tem processo;
a visão geral cruza com a lista de jogos para mostrar os parados.

### 2. Miniaturas dos jogos adicionados

`TabsHost` ganha captura de miniatura igual à do `BrowserHost` (JPEG, largura reduzida — 480px basta para miniatura) e
expõe `previewDataUrl` em `OtherTabInfo`.

**Quando capturar (antiobjetivo de CPU):** só enquanto a visão geral estiver aberta. A UI avisa o processo principal
(`overview:watch` on/off por IPC); com ela aberta, capturar cada página a cada ~10 s, uma por vez. Fora disso, nada
de captura periódica. Para o PokéIdle, a mesma regra estende o `capturePreview` existente.

### 2b. Páginas com problema (jogos adicionados)

Todas as contas salvas de um jogo adicionado abrem quando o app inicia (`TabsHost.start()`), então "aberta" sozinho
não informa nada. O `TabsHost` passa a detectar páginas caídas e expõe em `OtherTabInfo` um campo novo:

```ts
problem: null | "crashed" | "load-failed";
```

- `crashed`: evento `render-process-gone` da página (processo travou/morreu).
- `load-failed`: `did-fail-load` no frame principal (ignorar `ERR_ABORTED`, código -3, que é navegação cancelada).
- Limpa (`null`) no próximo `did-finish-load` bem-sucedido / ao recarregar.

A visão geral mostra "página com problema" + botão **Recarregar** (ação `reload` já existente no `TabsHost`), e esses
casos contam em "precisa de ação". A tela do jogo pode mostrar o mesmo aviso (opcional, a critério de quem implementa).

### 3. Medidor fixo (UI)

No rodapé do menu lateral (bloco onde hoje ficam `UpdateBanner` / `ConnectionIndicator`), uma linha:

```
⚙ CPU 14% · RAM 1,8 GB
```

- Trilho estreito (`rail:`): só um ícone com o valor de RAM; tooltip com os dois valores.
- Clicar abre a Visão geral.
- Só no desktop (`isDesktop()`); some no modo web.
- Valores pela mesma formatação do `ResourceMonitor` (`cpuLabel`, `memoryLabel` → mover para `lib/resources.ts`).

### 4. Tela "Visão geral"

Entrada no topo do menu lateral, acima do `GameSwitcher` (é do app, não de um jogo). Rota por hash `#visao-geral`.
Também no menu "Mais" do celular. Ao abrir, chama `useHideDeckViews(true)` e `overview:watch` on.

```
┌ Visão geral ─────────────────────────── CPU 14% · RAM 1,8 GB ┐
│ 2 jogos ativos · 6 contas abertas · 1 precisa de ação         │
├───────────────────────────────────────────────────────────────┤
│ [P] PokéIdle           3/4 conectadas · CPU 9% · 1,1 GB  [→]   │
│   ● acc1  Conectado        direta                              │
│   ● acc2  Conectado        navegador   [miniatura]             │
│   ● acc3  Ação necessária  direta                              │
│ [L] Lolidle            2 abertas · CPU 5% · 700 MB       [→]   │
│   [miniatura] Conta 1          [miniatura] Conta 2             │
│ [X] OutroJogo          nenhuma conta aberta              [→]   │
└───────────────────────────────────────────────────────────────┘
```

- **Regras de contagem** (decididas pela pessoa; seguem os rótulos que ela já vê no `StatusPill`):
  - PokéIdle, por conta **habilitada**, usando o estado derivado do `StatusPill` (status + `state` do núcleo):
    - **aberta:** Conectado, Conectando ou Em espera;
    - **precisa de ação:** "Ação necessária" (`blocked`) ou "Offline" de verdade — **não** conta Conectando, Pausado
      (pela pessoa) nem Em espera;
    - conta em modo Navegador que a pessoa ainda não abriu: rótulo "não aberta", não conta como aberta nem como problema.
    - "3/4" = abertas / habilitadas.
  - Jogos adicionados: **aberta** = página existente sem `problem`; **precisa de ação** = `problem` ≠ null.
  - **Jogo ativo:** tem ≥1 conta aberta.
  - Essas regras ficam numa função pura (`lib/overview.ts`), reutilizada pela tela, pelo seletor e pelo medidor.
- **Faixa de totais:** jogos ativos (com ≥1 conta conectada/aberta), contas abertas (somando todos os jogos), contas
  que precisam de ação (pelas regras acima).
- **Um cartão por jogo** (ordem do seletor): marca, nome, resumo de contas, CPU/RAM do jogo (do snapshot), botão
  "abrir" → `setCurrentGame(id)` e vai para a tela do jogo.
- **PokéIdle:** uma linha por conta com `StatusPill`, modo (direta/navegador) e miniatura se for de navegador.
  Clicar → seleciona o PokéIdle e abre a conta (`goToTab("dashboard", conta)` ou o Navegador, conforme o modo).
- **Jogos adicionados:** grade de miniaturas com nome da conta, selo "carregando" e ícone de áudio. Clicar → seleciona
  o jogo e foca a conta.
- Jogos sem contas: cartão compacto "nenhuma conta aberta".
- Modo web: sem CPU/RAM e sem miniaturas; resto igual (só o PokéIdle aparece).

### 5. Selos no seletor de jogos

No `GameList` (`GameSwitcher.tsx`), à direita do nome: PokéIdle `3/4` (conectadas/total); jogos adicionados `2`
(abertas). Ponto colorido se algum precisar de ação.

### 6. Monitor de recursos existente

O modal `ResourceMonitor` continua por jogo; ganha no topo a linha do total do app, para os números baterem com o
medidor fixo.

## Testes

- Desktop (vitest, mocks de Electron já existentes): soma do `app` no snapshot com processos de vários tipos; captura
  de miniatura do `TabsHost` só com `overview:watch` ligado; IPC `overview:watch` só aceito da janela principal
  (padrão `fromMain`).
- UI: funções puras de contagem (jogos ativos, contas abertas, precisam de ação) e formatação, testadas em
  `apps/ui/tests`.
- Verificação manual com `pnpm dev`: PokéIdle + 1 jogo adicionado com 2 contas.

## Decisões de quem escreveu (podem ser revistas)

- Miniaturas de views escondidas: `capturePage(undefined, { stayHidden: true })`, para não precisar mostrar a view.
- Miniaturas vão por um canal IPC próprio (`overview:previews`), não dentro do `bgame:state` (que é enviado a cada
  mudança de aba e não deve carregar imagens).
- `#visao-geral` tem prioridade sobre a tela do jogo atual em `App.tsx` (hoje `showBrowserGame` toma a tela inteira
  quando o jogo atual é adicionado).

## Deixado para quem implementar

- Componentização interna da tela e nomes de arquivos (`OverviewView.tsx` sugerido).
- Ícone da entrada no menu (lucide).
- Intervalo exato de captura (≈10 s) e largura da miniatura, desde que respeitem o antiobjetivo de CPU.
