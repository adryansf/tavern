import { useSyncExternalStore } from "react";

export type DeckLayout = "grid" | "cols" | "rows" | "focus";

interface DeckState {
  layout: DeckLayout;
  lastMulti: Exclude<DeckLayout, "focus">;
  zoom: number;
  muted: boolean;
  accountMuted: Record<string, boolean>;
  focusAccount: string | null;
  selectedAccount: string | null;
  inspectorOpen: boolean;
  addOpen: boolean;
  reloadSeq: number;
}

const KEY_LAYOUT = "deck.layout";
const KEY_MULTI = "deck.lastMulti";
const KEY_ZOOM = "deck.zoom";
const KEY_MUTED = "deck.muted";
const KEY_ACCOUNT_MUTED = "deck.accountMuted";
const KEY_INSPECTOR = "deck.inspector";

function readInspectorOpen(): boolean {
  try {
    const v = localStorage.getItem(KEY_INSPECTOR);
    if (v !== null) return v === "1";
    return typeof window !== "undefined" ? window.innerWidth >= 1280 : false;
  } catch {
    return false;
  }
}

function readStr<T extends string>(k: string, valid: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(k) as T | null;
    return v && valid.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

/** Zoom das janelas do jogo quando a pessoa nunca mexeu (o modo Foco sempre usa 100%). */
export const DEFAULT_DECK_ZOOM = 0.8;

function readZoom(): number {
  try {
    const raw = localStorage.getItem(KEY_ZOOM);
    if (raw === null) return DEFAULT_DECK_ZOOM;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0.5, Math.min(1.5, Math.round(n * 100) / 100)) : DEFAULT_DECK_ZOOM;
  } catch {
    return DEFAULT_DECK_ZOOM;
  }
}

function readMuted(): boolean {
  try {
    const v = localStorage.getItem(KEY_MUTED);
    return v === null ? true : v === "1";
  } catch {
    return true;
  }
}

function readAccountMuted(): Record<string, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY_ACCOUNT_MUTED) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"));
  } catch {
    return {};
  }
}

function writeStorage(key: string, val: string) {
  try {
    localStorage.setItem(key, val);
  } catch {
    /* ignore */
  }
}

let state: DeckState = {
  layout: readStr<DeckLayout>(KEY_LAYOUT, ["grid", "cols", "rows", "focus"], "grid"),
  lastMulti: readStr<Exclude<DeckLayout, "focus">>(KEY_MULTI, ["grid", "cols", "rows"], "grid"),
  zoom: readZoom(),
  muted: readMuted(),
  accountMuted: readAccountMuted(),
  focusAccount: null,
  selectedAccount: null,
  inspectorOpen: readInspectorOpen(),
  addOpen: false,
  reloadSeq: 0,
};

const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function useDeckState(): DeckState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );
}

export function setDeckLayout(layout: DeckLayout, focusAccount?: string | null) {
  const nextMulti = layout === "focus" ? state.lastMulti : layout;
  state = {
    ...state,
    layout,
    lastMulti: nextMulti,
    ...(focusAccount !== undefined ? { focusAccount } : {}),
  };
  writeStorage(KEY_LAYOUT, layout);
  if (layout !== "focus") writeStorage(KEY_MULTI, layout);
  emit();
}

export function setFocusedDeckAccount(accountId: string | null) {
  state = { ...state, focusAccount: accountId };
  emit();
}

export function toggleFocusAccount(accountId: string) {
  if (state.layout === "focus" && state.focusAccount === accountId) {
    setDeckLayout(state.lastMulti);
  } else {
    setDeckLayout("focus", accountId);
  }
}

export function setDeckZoom(nextZoom: number) {
  const zoom = Math.max(0.5, Math.min(1.5, Math.round(nextZoom * 100) / 100));
  state = { ...state, zoom };
  writeStorage(KEY_ZOOM, String(zoom));
  emit();
}

export function setDeckMuted(muted: boolean) {
  state = { ...state, muted };
  writeStorage(KEY_MUTED, muted ? "1" : "0");
  emit();
}

export function setDeckAccountMuted(accountId: string, muted: boolean) {
  const accountMuted = { ...state.accountMuted, [accountId]: muted };
  state = { ...state, accountMuted };
  writeStorage(KEY_ACCOUNT_MUTED, JSON.stringify(accountMuted));
  emit();
}

export function openDeckAdd() {
  state = { ...state, addOpen: true };
  emit();
}

export function closeDeckAdd() {
  state = { ...state, addOpen: false };
  emit();
}

export function setSelectedDeckAccount(accountId: string | null) {
  state = { ...state, selectedAccount: accountId };
  emit();
}

export function setDeckInspectorOpen(open: boolean) {
  state = { ...state, inspectorOpen: open };
  writeStorage(KEY_INSPECTOR, open ? "1" : "0");
  emit();
}

export function toggleDeckInspector() {
  setDeckInspectorOpen(!state.inspectorOpen);
}

export function triggerDeckReloadAll() {
  state = { ...state, reloadSeq: state.reloadSeq + 1 };
  emit();
}
