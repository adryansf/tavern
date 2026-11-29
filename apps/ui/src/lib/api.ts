import { useEffect, useState } from "react";
import type { PokemonRow, SellDepotResult } from "./types";
import { notifyVaultLocked } from "./admin";

/** Caminho da API com query string (a interface é servida pelo mesmo `app://` que responde /api). */
export function apiUrl(path: string, params: Record<string, string> = {}) {
  const qs = new URLSearchParams(params).toString();
  return `${path}${qs ? `?${qs}` : ""}`;
}

/**
 * Lista de Pokémons (pesada: busca sob demanda e atualiza a cada 15s enquanto
 * montado). `refreshNonce` força uma busca imediata quando muda (ex.: depois
 * de vender o Depot) sem esperar o próximo ciclo de 15s.
 */
export function usePokemons(account: string, refreshNonce = 0) {
  const [rows, setRows] = useState<PokemonRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch(apiUrl("/api/pokemons", account === "all" ? {} : { account }));
        if (r.status === 423) notifyVaultLocked();
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        if (alive) {
          setRows(j.pokemons as PokemonRow[]);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "erro");
      }
    };
    if (refreshNonce === 0) setRows(null); // só mostra "Carregando…" na troca de conta, não no refresh pós-venda
    void load();
    const i = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(i);
    };
  }, [account, refreshNonce]);

  return { rows, error };
}

/**
 * Vende o Depot (shop.sellAllPokemons) de uma conta ("acc1") ou de todas ("all").
 * AÇÃO IRREVERSÍVEL no jogo — o chamador deve confirmar com o usuário antes.
 */
export async function sellDepot(account: string): Promise<SellDepotResult[]> {
  const r = await fetch(apiUrl("/api/sell-depot", account === "all" ? {} : { account }), { method: "POST" });
  if (r.status === 423) notifyVaultLocked();
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
  return (j?.results as SellDepotResult[]) ?? [];
}

// ------------------------------------------------------------ sprites de Pokémon

export interface Atlas {
  cell: number;
  cols: number;
  rows: number;
  version?: string;
  image: string;
  slots: Record<string, [number, number]>;
}

let atlas: Atlas | null = null;
let atlasPromise: Promise<void> | null = null;
const atlasListeners = new Set<() => void>();

const ATLAS_REFRESH_MS = 5 * 60_000;

function fetchAtlas(): Promise<void> {
  return fetch(apiUrl("/api/sprite-atlas"), { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("atlas"))))
    .then((j: Atlas) => {
      if (atlas && j.version && j.version === atlas.version) return; // nada novo: não redesenha
      atlas = j;
      atlasListeners.forEach((l) => l());
    });
}

function loadAtlas() {
  if (atlasPromise) return;
  atlasPromise = fetchAtlas().catch(() => {
    atlasPromise = null; // tenta de novo na próxima montagem
  });
  // O jogo troca o atlas a cada atualização: sem isto, o painel aberto fica com retratos trocados até recarregar.
  setInterval(() => void fetchAtlas().catch(() => {}), ATLAS_REFRESH_MS);
}

/** Índice de retratos (looktype -> célula do atlas do jogo), carregado uma vez. */
export function useAtlas(): Atlas | null {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    atlasListeners.add(l);
    loadAtlas();
    return () => {
      atlasListeners.delete(l);
    };
  }, []);
  return atlas;
}
