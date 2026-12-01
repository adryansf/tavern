# Visão geral e medidor de recursos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Medidor fixo de CPU/RAM do app inteiro e uma tela "Visão geral" com todos os jogos (conexão direta e
navegador), contas, estados, miniaturas e páginas com problema.

**Architecture:** O processo principal (Electron) passa a somar todos os processos no snapshot de recursos, detectar
páginas caídas nos jogos adicionados e capturar miniaturas só enquanto a UI pedir (`overview:watch`). A UI ganha uma
lib pura de contagem (`lib/overview.ts`), o medidor no menu lateral, a rota `#visao-geral` e selos no seletor.

**Tech Stack:** Electron 45, React + Tailwind + framer-motion + lucide-react, Vitest (environment `node`), pnpm.

**Spec:** `docs/superpowers/specs/2026-11-30-visao-geral-design.md`

## Global Constraints

- Todo texto visível em pt/en/es via `msgs()` de `@/lib/i18n` (veja `docs/i18n.md`).
- Overlays/telas que cobrem as views nativas chamam `useHideDeckViews(true)` (`@/lib/deckOverlay`).
- IPC vindo da UI só é aceito da janela principal: checar `fromMain(e)` (`apps/desktop/src/main.ts`).
- Modo web (sem `window.tavern`): nada de medidor, CPU/RAM ou miniaturas; o resto funciona.
- Miniaturas: **só** com a visão geral aberta; intervalo de 10 s; uma captura por vez; JPEG largura máx. 480 px,
  qualidade 65; `capturePage(undefined, { stayHidden: true })`.
- `did-fail-load` com `errorCode === -3` (ERR_ABORTED) ou `isMainFrame === false` não é problema.
- Não existe flag "habilitada" nas contas do PokéIdle: o total do "abertas/total" é **todas** as contas (`useAccountIds()`).
- Rodar testes da raiz do repo: `npx vitest run <caminho>`; typecheck: `pnpm -C apps/desktop typecheck` e
  `pnpm -C apps/ui exec tsc --noEmit` (ou o script `typecheck` da UI, se existir).
- Commits em pt-BR, estilo `feat(escopo): ...`, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- Conta PokéIdle pausada pela pessoa (`paused: true`, status `offline`) **não** pode contar como "precisa de ação" → teste em Task 4.
- Conta em modo Navegador nunca aberta (`control.browserOpen === false`) não conta como aberta nem problema → teste em Task 4.
- Página de jogo adicionado que redireciona/cancela navegação (`did-fail-load` -3) não vira "problema"; recarregar com sucesso limpa o problema → testes em Task 2.
- Fechar a visão geral (ou a janela principal ser destruída) para o timer de captura → teste em Task 3.
- Total do app conta o núcleo uma vez só (ele já é um processo de `getAppMetrics()`) → teste em Task 1.

---

### Task 1: Total do app no snapshot de recursos

**Files:**
- Create: `apps/desktop/src/resource-totals.ts`
- Modify: `apps/desktop/src/main.ts` (`sampleResources`, ~linhas 235-302)
- Modify: `apps/ui/src/lib/transport.ts` (`ResourceSnapshot`)
- Test: `apps/desktop/tests/resource-totals.test.ts`

**Interfaces:**
- Produces: `sumAppMetrics(metrics: ReadonlyArray<{ cpu: { percentCPUUsage: number }; memory: { workingSetSize: number } }>): { cpuPercent: number; memoryMb: number }` (KB → MB dividindo por 1024).
- Produces: `ResourceSnapshot.app: { cpuPercent: number; memoryMb: number }` (desktop e UI).

- [ ] **Step 1: Teste que falha**

```ts
it("soma todos os processos do app (núcleo incluso, uma vez)", () => {
  const m = (cpu: number, kb: number) => ({ cpu: { percentCPUUsage: cpu }, memory: { workingSetSize: kb } });
  expect(sumAppMetrics([m(1.5, 102400), m(10, 204800), m(0.5, 51200)])).toEqual({ cpuPercent: 12, memoryMb: 350 });
  expect(sumAppMetrics([])).toEqual({ cpuPercent: 0, memoryMb: 0 });
});
```

- [ ] **Step 2:** `npx vitest run apps/desktop/tests/resource-totals.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `sumAppMetrics`; em `sampleResources`, `latestResources = { sampledAt, app: sumAppMetrics(metrics), games: [...] }`; adicionar `app` ao tipo `ResourceSnapshot` (tipo local de `main.ts` e `apps/ui/src/lib/transport.ts`).
- [ ] **Step 4:** Teste passa; `npx vitest run apps/desktop/tests` e typecheck do desktop verdes.
- [ ] **Step 5:** Commit `feat(desktop): total de CPU e RAM do app no snapshot de recursos`.

### Task 2: Páginas com problema nos jogos adicionados

**Files:**
- Modify: `apps/desktop/src/tabs-host.ts` (`Tab`, `OtherTabInfo`, `info()`, `wire()`, `reload()`)
- Modify: `apps/ui/src/lib/transport.ts` (`OtherTabInfo`)
- Test: `apps/desktop/tests/tabs-host.test.ts`

**Interfaces:**
- Produces: `OtherTabInfo.problem: null | "crashed" | "load-failed"` (desktop e UI).

- [ ] **Step 1: Testes que falham** (no estilo do arquivo, emitindo eventos no `webContents` mockado):
  - `render-process-gone` → `list()[0].problem === "crashed"` e `onChange` chamado.
  - `did-fail-load` com `(e, -105, "NAME_NOT_RESOLVED", url, true)` → `"load-failed"`.
  - `did-fail-load` com código `-3` → continua `null`; com `isMainFrame=false` → `null`.
  - depois de `"load-failed"`, `did-finish-load` → `null`.
  - `reload(id)` limpa `problem` antes de recarregar.
- [ ] **Step 2:** `npx vitest run apps/desktop/tests/tabs-host.test.ts` → FAIL.
- [ ] **Step 3:** Campo `problem` no `Tab` (inicial `null`), listeners em `wire()` (chamando `this.notify()`), `info()` expõe o campo, `reload()` zera.
- [ ] **Step 4:** Testes passam; typecheck desktop.
- [ ] **Step 5:** Commit `feat(desktop): detecta páginas caídas nos jogos adicionados`.

### Task 3: Miniaturas sob demanda (`overview:watch`)

**Files:**
- Create: `apps/desktop/src/overview-previews.ts`
- Modify: `apps/desktop/src/tabs-host.ts` (método `capturePreviews`)
- Modify: `apps/desktop/src/browser-host.ts` (método `capturePreviews`)
- Modify: `apps/desktop/src/main.ts` (IPC `overview:watch`), `apps/desktop/src/preload.ts` (`overview`)
- Modify: `apps/ui/src/lib/transport.ts` (`OverviewBridge`, `TavernBridge.overview?`)
- Test: `apps/desktop/tests/overview-previews.test.ts`

**Interfaces:**
- Produces: `TabsHost.capturePreviews(): Promise<Record<string, string>>` (id da aba → data URL) e
  `BrowserHost.capturePreviews(): Promise<Record<string, string>>` (accountId → data URL), capturando uma view por vez.
- Produces: `class OverviewPreviews { constructor(opts: { capture: () => Promise<OverviewPreviewsPayload>; send: (p: OverviewPreviewsPayload) => void; intervalMs?: number }); watch(on: boolean): void; stop(): void }` — `watch(true)` captura já e a cada `intervalMs` (padrão 10000), sem sobrepor capturas; `watch(false)`/`stop()` limpa o timer.
- Produces: `type OverviewPreviewsPayload = { pokeidle: Record<string, string>; games: Record<string, Record<string, string>> }`; canal `overview:previews`.
- Produces (UI): `window.tavern.overview?: { watch(on: boolean): void; onPreviews(cb: (p: OverviewPreviewsPayload) => void): () => void }`.

- [ ] **Step 1: Testes que falham** (com `vi.useFakeTimers()`):
  - sem `watch(true)`, `capture` nunca é chamado após 30 s;
  - `watch(true)` → 1 captura imediata e `send` com o resultado; +10 s → 2ª;
  - captura lenta (promise pendente) não dispara outra ao fim do intervalo;
  - `watch(false)` → nenhuma captura nos 30 s seguintes; `watch(true)` duas vezes não cria dois timers.
- [ ] **Step 2:** `npx vitest run apps/desktop/tests/overview-previews.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `OverviewPreviews`; `capturePreviews` nos dois hosts (`capturePage(undefined, { stayHidden: true })`, redimensiona para ≤480 px, `toJPEG(65)`, pula views destruídas/imagens vazias); em `main.ts` instanciar com `capture` juntando `browserHost` e cada `browserGames.host(id)`, `send` para `mainWindow.webContents` (se existir); `ipcMain.on("overview:watch", (e, on) => fromMain(e) && previews.watch(on === true))`; `previews.stop()` quando a janela principal fecha. Preload expõe `overview`.
- [ ] **Step 4:** Testes passam; `npx vitest run apps/desktop/tests` (inclui `desktop.test.ts`, ajustar mocks se `capturePage` faltar); typecheck.
- [ ] **Step 5:** Commit `feat(desktop): miniaturas das contas sob demanda para a visão geral`.

### Task 4: Regras de contagem (`lib/overview.ts`)

**Files:**
- Create: `apps/ui/src/lib/overview.ts`
- Modify: `apps/ui/src/components/StatusPill.tsx` (usar `statusKey`)
- Modify: `apps/ui/src/lib/resources.ts` (receber `cpuLabel`/`memoryLabel`), `apps/ui/src/components/ResourceMonitor.tsx` (importar de lá)
- Test: `apps/ui/tests/overview.test.ts`

**Interfaces:**
- Produces: `statusKey(status: StatusPillStatus, paused?: boolean, state?: string): StatusPillStatus` — exatamente a derivação atual do `StatusPill` (connecting → paused_manual → status).
- Produces: `type AccountKind = "open" | "action" | "paused" | "not-opened"`;
  `classifyCoreAccount(a: Pick<AccountSnapshot, "status" | "paused" | "state" | "control">): AccountKind` —
  `control?.mode === "browser" && !control.browserOpen` → `not-opened`; senão por `statusKey`: online/connecting/paused_cooldown → `open`; paused_manual → `paused`; blocked/offline → `action`.
- Produces: `interface GameCount { open: number; total: number; action: number }`;
  `countCore(accounts: AccountSnapshot[]): GameCount`; `countTabs(tabs: Pick<OtherTabInfo, "problem">[]): GameCount` (aberta = sem `problem`; ação = com `problem`);
  `overviewTotals(games: GameCount[]): { activeGames: number; openAccounts: number; actionAccounts: number }` (ativo = `open > 0`).
- Produces: `cpuLabel(v: number): string`, `memoryLabel(mb: number): string` em `lib/resources.ts` (movidos do `ResourceMonitor`, mesma saída).

- [ ] **Step 1: Testes que falham:**

```ts
expect(classifyCoreAccount({ status: "offline", paused: true })).toBe("paused");
expect(classifyCoreAccount({ status: "offline", state: "CONNECTING" })).toBe("open");
expect(classifyCoreAccount({ status: "paused_cooldown" })).toBe("open");
expect(classifyCoreAccount({ status: "blocked" })).toBe("action");
expect(classifyCoreAccount({ status: "offline" })).toBe("action");
expect(classifyCoreAccount({ status: "offline", control: { mode: "browser", paused: false, reason: null, browserOpen: false } })).toBe("not-opened");
expect(countTabs([{ problem: null }, { problem: "crashed" }])).toEqual({ open: 1, total: 2, action: 1 });
expect(overviewTotals([{ open: 3, total: 4, action: 1 }, { open: 0, total: 2, action: 2 }, { open: 2, total: 2, action: 0 }]))
  .toEqual({ activeGames: 2, openAccounts: 5, actionAccounts: 3 });
```

- [ ] **Step 2:** `npx vitest run apps/ui/tests/overview.test.ts` → FAIL.
- [ ] **Step 3:** Implementar; `StatusPill` passa a usar `statusKey` (sem mudar comportamento).
- [ ] **Step 4:** Testes passam; `npx vitest run apps/ui/tests`; typecheck da UI.
- [ ] **Step 5:** Commit `feat(ui): regras de contagem da visão geral`.

### Task 5: Tela "Visão geral" + medidor fixo

**Files:**
- Create: `apps/ui/src/lib/overviewData.ts` (hooks), `apps/ui/src/components/OverviewView.tsx`, `apps/ui/src/components/ResourceMeter.tsx`
- Modify: `apps/ui/src/App.tsx` (rota `visao-geral`, entrada acima do `GameSwitcher`, menu "Mais", medidor no rodapé)

**Interfaces:**
- Consumes: Task 1 (`snapshot.app`), Task 2 (`problem`), Task 3 (`window.tavern.overview`), Task 4 (contagens, labels).
- Produces: `useAllBrowserGameTabs(): Record<string, OtherTabInfo[]>` (assina `browserGames.accounts(id).list/onChange` de cada jogo de `useGames()` com `kind === "browser"`); `useOverviewPreviews(active: boolean): OverviewPreviewsPayload | null` (chama `overview.watch(true)` ao montar e `watch(false)` ao desmontar).
- Produces: `<ResourceMeter onOpen={() => void} />` — `CPU x% · RAM y` de `useResourceSnapshot()?.app`; `null` fora do desktop ou sem snapshot; no trilho (`rail:`) só ícone + RAM, `title` com os dois valores.
- Produces: `<OverviewView />`.

- [ ] **Step 1:** Hooks em `overviewData.ts` (sem teste unitário: só ligam bridges; lógica fica na Task 4).
- [ ] **Step 2:** `OverviewView`: `useHideDeckViews(true)`; faixa de totais (`overviewTotals`) + CPU/RAM do app; um cartão por jogo de `useGames()` na ordem do seletor, com `countCore`/`countTabs`, CPU/RAM do jogo de `snapshot.games` e botão abrir (`setCurrentGame(id)` + `goToTab("dashboard")`); PokéIdle: linha por conta com `StatusPill`, modo, rótulo "não aberta" quando `not-opened`, miniatura de `previews.pokeidle[id]` se houver; clique: direta → `goToTab("dashboard")`, navegador → `goToTab("navegador")`; jogos adicionados: grade de miniaturas (`previews.games[gameId][tabId]`), nome (`name || pageTitle`), selo carregando/áudio, e com `problem` um aviso "Página com problema" + botão Recarregar (`browserGames.accounts(gameId).reload(id)`); jogo sem contas: "Nenhuma conta aberta". Clicar numa miniatura de jogo adicionado → `setCurrentGame(gameId)` (o painel mostra todas as contas lado a lado).
- [ ] **Step 3:** `App.tsx`: `"visao-geral"` no tipo `Tab`/hash; `showBrowserGame = browserOnly && tab !== "config" && tab !== "visao-geral"`; título da seção "Visão geral"; `NavItem` (ícone `LayoutGrid`) acima do `GameSwitcher`; entrada no menu "Mais" do celular; `<ResourceMeter onOpen={() => go("visao-geral")} />` no rodapé do menu lateral.
- [ ] **Step 4:** Typecheck da UI; `npx vitest run apps/ui/tests`; `pnpm -C apps/desktop dev` e conferir manualmente: medidor muda a cada 2 s; visão geral com PokéIdle + 1 jogo adicionado com 2 contas; miniaturas aparecem em ≤10 s e param de ser capturadas ao sair da tela; desligar a rede e clicar Recarregar numa conta de jogo adicionado mostra "Página com problema"; religar e Recarregar limpa.
- [ ] **Step 5:** Commit `feat(ui): tela de visão geral e medidor de CPU/RAM do app`.

### Task 6: Selos no seletor e total no monitor de recursos

**Files:**
- Modify: `apps/ui/src/components/GameSwitcher.tsx` (`GameList`)
- Modify: `apps/ui/src/components/ResourceMonitor.tsx`

**Interfaces:**
- Consumes: Task 4 (`countCore`, `countTabs`), Task 5 (`useAllBrowserGameTabs`), Task 1 (`snapshot.app`).

- [ ] **Step 1:** `GameList`: à direita do nome, PokéIdle `open/total`, jogos adicionados `open`; ponto `bg-danger` se `action > 0` (com texto `sr-only` traduzido).
- [ ] **Step 2:** `ResourceMonitor`: linha "Tavern · app inteiro" com `cpuLabel(app.cpuPercent)` e `memoryLabel(app.memoryMb)` acima do cartão do jogo.
- [ ] **Step 3:** Typecheck da UI; `npx vitest run apps/ui/tests apps/desktop/tests`.
- [ ] **Step 4:** Commit `feat(ui): selos de contas no seletor e total do app no monitor`.
