import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { call } from "@/lib/admin";

/**
 * Um jogo do seletor. `kind`:
 *  - "core": módulo do núcleo com automação (PokéIdle), vem de GET /api/host/info;
 *  - "browser": adicionado pela pessoa a partir do endereço; até 4 contas lado a lado, sem automação.
 */
export interface GameInfo {
  id: string;
  name: string;
  site: string | null;
  kind?: "core" | "browser";
  /** Favicon do site (jogos adicionados pelo endereço). */
  icon?: string;
}

/**
 * Jogos que já têm interface neste app. Para somar um jogo novo: um módulo em games/<id> registrado no host
 * (packages/host) e uma entrada aqui com a cor e a sigla do seletor; as seções dele entram em App.tsx.
 */
export const GAME_UI: Record<string, { mark: string; tint: string; logo?: string }> = {
  pokeidle: { mark: "P", tint: "#ff8fb1", logo: "/games/pokeidle.png" },
};

// ---------------------------------------------------------------- jogos adicionados pelo endereço (desktop)
let browserGames: GameInfo[] = [];
const browserSubs = new Set<() => void>();
let browserStarted = false;
function startBrowserGames() {
  const bridge = typeof window !== "undefined" ? window.tavern?.browserGames : undefined;
  if (browserStarted || !bridge) return;
  browserStarted = true;
  const set = (list: { id: string; name: string; url: string; icon?: string }[]) => {
    browserGames = list.map((g) => ({ id: g.id, name: g.name, site: g.url, kind: "browser" as const, ...(g.icon ? { icon: g.icon } : {}) }));
    browserSubs.forEach((f) => f());
  };
  bridge.onChange(set);
  void bridge.list().then(set).catch(() => {});
}
function useBrowserGames(): GameInfo[] {
  startBrowserGames();
  return useSyncExternalStore(
    (f) => {
      browserSubs.add(f);
      return () => browserSubs.delete(f);
    },
    () => browserGames,
  );
}

/** Ordem do seletor: primeiro os jogos do núcleo, depois os adicionados pelo endereço (só desktop). */
const ordered = (core: GameInfo[], added: GameInfo[]) => [...core, ...added];

const FALLBACK: GameInfo[] = [{ id: "pokeidle", name: "PokéIdle", site: "https://pokeidle.io", kind: "core" }];

let cache: GameInfo[] | null = null;
let inflight: Promise<GameInfo[]> | null = null;
function loadGames(): Promise<GameInfo[]> {
  if (cache) return Promise.resolve(cache);
  inflight ??= call<{ games?: GameInfo[] }>("GET", "/api/host/info")
    .then((r) => (r.games?.length ? r.games : FALLBACK))
    .catch(() => FALLBACK)
    .then((g) => (cache = g.filter((x) => x.id in GAME_UI).map((x) => ({ ...x, kind: "core" as const }))));
  return inflight;
}

/** Lista de jogos disponíveis, na ordem do seletor. */
export function useGames(): GameInfo[] {
  const [core, setCore] = useState<GameInfo[]>(cache ?? FALLBACK);
  const added = useBrowserGames();
  useEffect(() => {
    let alive = true;
    void loadGames().then((g) => alive && setCore(g));
    return () => {
      alive = false;
    };
  }, []);
  return useMemo(() => ordered(core, added), [core, added]);
}

const KEY = "game";
const read = () => {
  try {
    return localStorage.getItem(KEY) ?? "pokeidle";
  } catch {
    return "pokeidle";
  }
};
let current = read();
const subs = new Set<() => void>();
export function setCurrentGame(id: string) {
  current = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* sem armazenamento */
  }
  subs.forEach((f) => f());
}
/** Jogo aberto no app. Cai no primeiro da lista se o salvo não existir mais. */
export function useCurrentGame(): GameInfo {
  const games = useGames();
  const id = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => current,
  );
  return games.find((g) => g.id === id) ?? games[0] ?? FALLBACK[0];
}

export const siteHost = (site: string | null) => (site ? site.replace(/^https?:\/\//, "").replace(/\/$/, "") : "");
