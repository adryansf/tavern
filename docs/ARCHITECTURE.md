# Architecture

```
apps/desktop (Electron)
  main: windows, tray, BrowserBridge
  utilityProcess: core runtime (packages/host)
  renderer: React UI (apps/ui)
        |
        GameModule.create(HostContext) -> GameRuntime { router, start, stop }
            games/pokeidle (game logic)
            packages/core  (router, hub, vault, db, net, browser contract, py/time helpers)
```

## Transport

- The UI keeps calling the same paths (`/api/...`). Desktop: the renderer's requests travel over a MessagePort
  to the core.
- Streams are **Hub topics** published by the runtime:
  - `"telemetry"`: the runtime publishes the `build_snapshot()` object (`{type:"snapshot", ts, accounts:[...]}`)
    every `interval` seconds **only while `hub.subscribers("telemetry") > 0`**. The host transport delta-encodes it
    (core `DeltaEncoder`) and the UI shim rebuilds the full snapshot, so the UI code is unchanged.
  - `"chat"`: chat messages, same JSON the UI renders.
- `GET /api/telemetry` (one-shot snapshot) stays as a route.

## Vault and secrets

- One master password protects everything. `Vault` (core) keeps the DEK in memory while unlocked.
- The vault header is owned by the host: `<dataDir>/vault.json` (one master password for every game).
  `ctx.vault` arrives already constructed (possibly locked). The Store can be opened while the vault is locked;
  reading a secret while locked throws `VaultError`.
- "Remember on this computer": the DEK is kept by a `KeyKeeper` — in the desktop app, Electron `safeStorage`
  (DPAPI / Keychain / libsecret; disabled on Linux without a keyring).
- Secret columns are stored sealed (`v1.` prefix) with AAD binding them to their slot:
  - `accounts.token` → AAD `account:<id>:token`; `accounts.device_id` → `account:<id>:device_id`
  - settings `discord_webhook`, `telegram_bot_token`, `device_id` → `setting:<key>`
- Device ID: one `id-dispositivo` for the whole app (setting `device_id`), copied to every `accounts.device_id`, like a
  regular browser. The game counts accounts per device (its terms: up to 4), so the app never gives each account its
  own ID. `AccountManager.startAll` unifies older installs; changing it on one account changes it on all.
  The Store receives a `SecretBox` (the Vault) in its constructor; tests use `plainBox`.
- **Limit — browser-mode sessions**: an account in `"browser"` mode also has its session (`sessao` = `{nick, token}`)
  in the page's `localStorage`, inside the persistent partition `persist:pokeidle:acc<id>` under Electron's userData.
  Chromium does not encrypt `localStorage`, so for those accounts the token is readable on disk without the master
  password (cookies are encrypted with the OS key via the `enableCookieEncryption` fuse). The vault protects the
  token in `app.db`; it cannot protect what the game site itself stores in its own storage.
- Auth routes map onto the vault (same response shapes the UI's `AuthGate` expects):
  - `GET /api/auth/status` → `setup` when the vault is uninitialized, `login` when locked, logged-in when unlocked
    (there are no sessions: being logged in means the vault is unlocked).
  - `POST /api/auth/setup` → `vault.initialize(password, {remember})`; `POST /api/auth/login` → `vault.unlock`;
    `POST /api/auth/logout` → `vault.lock()`; `POST /api/auth/password` → `vault.changePassword`.
  - While locked every other `/api/*` route answers **423** `{detail: "locked"}`. The runtime `start()` (accounts
    connecting) only happens after the first unlock; `lock()` while running keeps connections alive (keys already in
    memory of each connection) but blocks the API until unlocked again.

## Account transport modes

`accounts.options.mode`: `"browser"` (default for new accounts added via browser login — the game runs inside an
embedded Chromium `WebContentsView` with frames relayed by `BrowserBridge`) or `"direct"` (after login, users can
switch an account to the lightweight WebSocket protocol, and switch back to `"browser"` at any time). Re-login reuses
`POST /api/login-window` (`relogin: true`) and updates the account via `PATCH /api/accounts/:id` (`login_id`).

- `AccountConnection` opens a `FrameConnection`: `DirectSocket.connect(wsUrl, {pingInterval, pingTimeout})`
  or `ctx.browser.open({profileId: "pokeidle:acc<id>", url: "https://pokeidle.io/app", wsMatch: "pokeidle.io",
  localStorage: {sessao: JSON.stringify({nick, token}), "id-dispositivo": deviceId}}, conn.events())` wrapped in
  `BrowserFrameConnection`. In browser mode the page sends its own `hello`; the runtime waits for `welcome`
  without sending one. Everything after the welcome is identical.
- **Automation gate**: `conn.automationPaused` (+ reason `"manual" | "user-input"`). When paused, every *automatic*
  sender (balls, restock, auto-hunt, auto-center, features loops, pvp auto, sniper, pass auto-claim, hunt queue)
  skips its action; frame handling, stats, captures and notifications keep running. Actions requested explicitly
  from the panel still go through. Pausing cancels queued automatic actions (pending hunt etc.).
- Browser mode only: `onUserInput` → auto-pause when `options.auto_pause_on_input` (default true); auto-resume after
  `options.auto_resume_minutes` (default 5, 0 = never) without input. The page shows a banner
  (`session.setBanner`). `POST /api/accounts/:id/control` `{paused: boolean}` toggles it (`/automation` is the pre-existing toggles route); the snapshot exposes
  `control: {mode, paused, reason, browserOpen}` per account (additive field; `automation` already exists and is unrelated).
- "Open in browser" for a direct account: `POST /api/accounts/:id/open-browser` closes the direct socket, reconnects
  in browser mode with the session injected; when the window closes it returns to direct mode.
- Login window (`/api/login-window`): implemented with `ctx.browser.open` (fresh profile, no injected session;
  once the app has a device ID, the profile starts with it as `id-dispositivo`), polling `readLocalStorage("sessao")` / `"id-dispositivo"`; `unavailable` when there is no browser bridge.

## Desktop process model

- **main** (`apps/desktop/src/main.ts`): windows, tray, single instance, `app://` protocol (serves `apps/ui` build and
  forwards `/api/*` to the core), `BrowserHost` (embedded multi-account `WebContentsView` deck in the main window with
  optional standalone popout windows, plus temporary standalone login windows; isolated `persist:<profile>` sessions,
  frames relayed by a script injected through CDP `Page.addScriptToEvaluateOnNewDocument`), `safeStorage` keeper.
- **core** (`apps/desktop/src/core-host.ts`, Electron `utilityProcess`): `createHost()` from `@tavern/host` with the game
  modules. Restarted automatically if it crashes.
- **renderer**: the React UI; its streams use a `MessagePort` connected straight to the core (no main-process hop).
- Closing the window keeps the app in the tray; accounts keep running.

## Adding a game

- Backend: a `GameModule` (`id`, `name`, `site`, `create`) in `games/<id>`, registered in the host's `games` list
  (`apps/desktop/src/core-host.ts`). `GET /api/host/info` lists the registered games for the UI.
- UI: an entry in `apps/ui/src/lib/games.ts` (`GAME_UI`: mark + color + optional `logo` for the game picker) and the game's sections in
  `App.tsx`. The game picker (`components/GameSwitcher.tsx`) only lists games that have both.
- Game-specific settings (accounts, game connection/notifications, item language) belong inside the game's own screens (`#ajustes`), while `Configurações` (`#config`) is reserved for system-wide settings (appearance, updates, vault security, about).
- Today every game route lives under `/api/...` without a game prefix (PokéIdle was first); a second game needs its
  routes and Hub topics namespaced (e.g. `/api/<id>/...`, `<id>:telemetry`) to avoid clashes.
