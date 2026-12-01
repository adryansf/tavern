import { useEffect, useState } from "react";
import { useGames } from "@/lib/games";
import type { OtherTabInfo, OverviewPreviewsPayload } from "@/lib/transport";

/** Contas (páginas) de cada jogo adicionado pelo endereço, por id do jogo. Vazio no modo web. */
export function useAllBrowserGameTabs(): Record<string, OtherTabInfo[]> {
  const games = useGames();
  // Só reassina quando a lista de jogos muda de fato (useGames devolve um array novo a cada troca).
  const key = games
    .filter((g) => g.kind === "browser")
    .map((g) => g.id)
    .join("\n");
  const [tabs, setTabs] = useState<Record<string, OtherTabInfo[]>>({});

  useEffect(() => {
    const ids = key ? key.split("\n") : [];
    // Jogos removidos saem do mapa.
    setTabs((prev) => {
      const keys = Object.keys(prev);
      if (keys.every((id) => ids.includes(id))) return prev;
      return Object.fromEntries(Object.entries(prev).filter(([id]) => ids.includes(id)));
    });
    const api = window.tavern?.browserGames;
    if (!api || ids.length === 0) return;
    let alive = true;
    const offs = ids.map((id) => {
      const bridge = api.accounts(id);
      let pushed = false; // um onChange que chega antes da lista inicial vale mais que ela
      const set = (list: OtherTabInfo[]) => {
        if (alive) setTabs((prev) => ({ ...prev, [id]: list }));
      };
      void bridge
        .list()
        .then((list) => !pushed && set(list))
        .catch(() => {});
      return bridge.onChange((list) => {
        pushed = true;
        set(list);
      });
    });
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, [key]);

  return tabs;
}

/**
 * Miniaturas das contas enquanto `active` (a visão geral aberta). O processo principal só captura entre
 * `watch(true)` e `watch(false)`; ao desmontar, sempre desliga. `null` no modo web ou antes da primeira rodada.
 */
export function useOverviewPreviews(active: boolean): OverviewPreviewsPayload | null {
  const [previews, setPreviews] = useState<OverviewPreviewsPayload | null>(null);
  useEffect(() => {
    const api = window.tavern?.overview;
    if (!active || !api) return;
    const off = api.onPreviews(setPreviews);
    api.watch(true);
    return () => {
      off();
      api.watch(false);
    };
  }, [active]);
  return previews;
}
