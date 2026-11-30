/**
 * Estatísticas de uso da interface (só no app desktop). Tudo passa pelo processo principal, que confere a permissão e
 * a lista fechada de eventos e propriedades (apps/desktop/src/privacy-telemetry.ts): sem permissão, nada sai.
 *
 * Nunca acrescente aqui nick, ids de conta, nomes de jogos adicionados pelo endereço, valores do jogo ou texto digitado.
 * Novos eventos exigem atualizar docs/PRIVACY.md e subir a versão do consentimento no processo principal.
 */
import { useEffect } from "react";
import { useGames } from "@/lib/games";
import { useHasSnapshot } from "@/lib/telemetry";

type UsageEvent =
  | { event: "tavern_section_viewed"; section: string }
  | { event: "tavern_onboarding_closed"; step: number }
  | { event: "tavern_usage_summary"; accounts: number; browserGames: number };

function send(event: UsageEvent) {
  try {
    window.tavern?.privacy?.track?.(event);
  } catch {
    // Estatística nunca quebra o app.
  }
}

/** Seção aberta (o processo principal envia no máximo uma vez por seção em cada sessão). */
export const trackSection = (section: string) => send({ event: "tavern_section_viewed", section });

/** Guia inicial fechado, com a etapa em que estava (0 a 3). */
export const trackOnboardingClosed = (step: number) => send({ event: "tavern_onboarding_closed", step });

/**
 * Resumo diário: quantas contas e jogos adicionados pelo endereço, que o processo principal reduz a faixas
 * (0, 1, 2-5, 6-10, 11+) e envia no máximo uma vez a cada 24 horas. Espera o primeiro retrato das contas.
 */
export function useUsageSummary(accounts: number) {
  const ready = useHasSnapshot();
  const browserGames = useGames().filter((g) => g.kind === "browser").length;
  useEffect(() => {
    if (ready) send({ event: "tavern_usage_summary", accounts, browserGames });
  }, [ready, accounts, browserGames]);
}
