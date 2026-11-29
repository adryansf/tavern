import { createContext, useContext } from "react";
import type { Listing } from "@/lib/market";

export type MarketSection = "items" | "pokemon" | "stats" | "price" | "worth" | "fees" | "sales" | "auto" | "mine";
export const SECTIONS: MarketSection[] = ["items", "pokemon", "stats", "price", "worth", "fees", "sales", "auto", "mine"];

/** Atalhos entre as abas do Mercado: um anúncio da vitrine vai para o Precificar ou para o "Vale a pena?". */
export interface MarketNav {
  go: (s: MarketSection) => void;
  /** anúncio escolhido na vitrine para precificar ou comparar */
  listing: Listing | null;
  openWith: (s: "price" | "worth", l: Listing) => void;
}
export const MarketNavCtx = createContext<MarketNav>({ go: () => {}, listing: null, openWith: () => {} });
export const useMarketNav = () => useContext(MarketNavCtx);
