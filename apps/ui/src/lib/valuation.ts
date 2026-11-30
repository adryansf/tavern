import { useEffect, useState } from "react";
import { call } from "./admin";
import { locale, msgs, tr } from "./i18n";

const m = msgs({
  erro: { pt: "Erro", en: "Error", es: "Error" },
});

export interface Valuation {
  usdPerGem: number | null;
  days: number;
  items: Record<string, { gems: number; sold?: number | null }>;
  shinies: { account: number; id: number; name: string; gems: number | null }[];
  pending: number;
}

/** Valor estimado (em Gemas) dos itens e shinies. Atualiza a cada 5 min (e a cada 8 s enquanto faltam preços de shiny). */
export function useValuation(enabled = true) {
  const [data, setData] = useState<Valuation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let startupRetries = 0;
    const load = async () => {
      try {
        const v = await call<Valuation | null>("GET", "/api/market/valuation");
        if (!alive) return;
        if (!v || typeof v !== "object" || !v.items) {
          // No modo VITE_MOCK, o fetch pode rodar antes de import("./mock") instalar o interceptador.
          if (startupRetries < 6) {
            startupRetries++;
            timer = setTimeout(load, 300);
            return;
          }
          throw new Error(tr(m.erro));
        }
        startupRetries = 0;
        setData(v);
        setError(null);
        setLoading(false);
        timer = setTimeout(load, v.pending > 0 ? 8000 : 300000);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : tr(m.erro));
        setLoading(false);
        timer = setTimeout(load, 60000);
      }
    };
    void load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [enabled]);

  return { data, error, loading };
}

export const gemsToUsd = (gems: number, v: Valuation | null) => (v?.usdPerGem ? gems * v.usdPerGem : null);
export const fmtUsd = (n: number) => `US$ ${n.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
