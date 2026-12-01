import { Activity, Cpu, MemoryStick, X } from "lucide-react";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { useEscape } from "@/lib/escape";
import { cpuLabel, memoryLabel, useResourceSnapshot } from "@/lib/resources";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  monitor: { pt: "Monitoramento de recursos", en: "Resource monitor", es: "Monitor de recursos" },
  consumo: { pt: "Consumo de recursos", en: "Resource usage", es: "Consumo de recursos" },
  usoConta: { pt: "Uso de cada conta, medido pelo processo", en: "Usage per account, measured by process", es: "Uso de cada cuenta, medido por proceso" },
  usoJogo: { pt: "Uso do jogo e divisão estimada por conta", en: "Game usage and estimated split per account", es: "Uso del juego y reparto estimado por cuenta" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  todas: { pt: "todas as contas", en: "all accounts", es: "todas las cuentas" },
  memoria: { pt: "Memória", en: "Memory", es: "Memoria" },
  porConta: { pt: "Por conta", en: "Per account", es: "Por cuenta" },
  atualiza: { pt: "Atualiza a cada 2 s", en: "Updates every 2 s", es: "Se actualiza cada 2 s" },
  contaNavegador: { pt: "Conta no navegador · medido pelo processo", en: "Browser account · measured by process", es: "Cuenta en el navegador · medido por proceso" },
  navegador: { pt: "Navegador", en: "Browser", es: "Navegador" },
  direta: { pt: "Conexão direta", en: "Direct connection", es: "Conexión directa" },
  parcela: { pt: "parcela do núcleo estimada", en: "estimated core share", es: "parte estimada del núcleo" },
  aguardando: {
    pt: "Aguardando as contas conectadas para montar a divisão por conta.",
    en: "Waiting for connected accounts to build the per-account split.",
    es: "Esperando a las cuentas conectadas para armar el reparto por cuenta.",
  },
  nota: {
    pt: "O total do jogo mede o processo do núcleo e os renderers do Navegador. Por conta, o renderer é medido quando existe; o consumo do núcleo é compartilhado e dividido igualmente como estimativa.",
    en: "The game total measures the core process and the Browser renderers. Per account, the renderer is measured when there is one; core usage is shared and split evenly as an estimate.",
    es: "El total del juego mide el proceso del núcleo y los renderers del Navegador. Por cuenta, el renderer se mide cuando existe; el consumo del núcleo es compartido y se reparte por igual como estimación.",
  },
  nenhuma: { pt: "Nenhuma conta aberta.", en: "No accounts open.", es: "No hay cuentas abiertas." },
  appInteiro: { pt: "Tavern · app inteiro", en: "Tavern · whole app", es: "Tavern · app completa" },
  coletando: { pt: "Coletando métricas do aplicativo…", en: "Collecting app metrics…", es: "Recopilando métricas de la aplicación…" },
});

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-well bg-tile px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-xs text-mute">{icon}{label}</div>
      <div className="tnum mt-1 font-display text-xl font-bold text-fg">{value}</div>
    </div>
  );
}

export function ResourceMonitor({ onClose, gameId = "pokeidle" }: { onClose: () => void; gameId?: string }) {
  const t = useT();
  useHideDeckViews(true);
  useEscape(onClose);
  const snapshot = useResourceSnapshot();
  // Jogos adicionados pelo endereço são medidos direto pelo processo de cada conta (página).
  const measured = gameId !== "pokeidle";
  const game = snapshot?.games.find((item) => item.id === gameId) ?? (measured ? undefined : snapshot?.games[0]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-label={t(m.monitor)} className="dialog max-h-[min(82vh,760px)] w-full max-w-2xl overflow-hidden p-4 sm:p-5">
        <header className="flex items-center justify-between gap-3 border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <Activity className="size-5 text-brand" aria-hidden />
            <div>
              <h2 className="font-display text-lg font-bold text-fg">{t(m.consumo)}</h2>
              <p className="text-xs text-mute">{measured ? t(m.usoConta) : t(m.usoJogo)}</p>
            </div>
          </div>
          <button type="button" className="btn !size-9 !min-h-9 !px-0" aria-label={t(m.fechar)} onClick={onClose}><X className="size-4" aria-hidden /></button>
        </header>

        <div className="max-h-[calc(min(82vh,760px)-78px)] space-y-4 overflow-y-auto pt-4">
          {snapshot?.app && (
            <section className="card p-3.5">
              <div className="mb-2 text-sm font-semibold text-fg">{t(m.appInteiro)}</div>
              <div className="grid grid-cols-2 gap-2">
                <Metric icon={<Cpu className="size-3.5" aria-hidden />} label="CPU" value={cpuLabel(snapshot.app.cpuPercent)} />
                <Metric icon={<MemoryStick className="size-3.5" aria-hidden />} label={t(m.memoria)} value={memoryLabel(snapshot.app.memoryMb)} />
              </div>
            </section>
          )}
          {game ? (
            <>
              <section className="card p-3.5">
                <div className="mb-2 text-sm font-semibold text-fg">{game.name} · {t(m.todas)}</div>
                <div className="grid grid-cols-2 gap-2">
                  <Metric icon={<Cpu className="size-3.5" aria-hidden />} label="CPU" value={cpuLabel(game.cpuPercent)} />
                  <Metric icon={<MemoryStick className="size-3.5" aria-hidden />} label={t(m.memoria)} value={memoryLabel(game.memoryMb)} />
                </div>
              </section>

              <section className="space-y-2">
                <div className="flex items-end justify-between gap-3">
                  <h3 className="text-sm font-semibold text-fg">{t(m.porConta)}</h3>
                  {snapshot?.sampledAt && <span className="text-[11px] text-mute">{t(m.atualiza)}</span>}
                </div>
                {game.accounts.length ? game.accounts.map((account) => (
                  <article key={account.accountId} className="card grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-fg">{account.nick}</div>
                      <div className="text-[11px] text-mute">{measured ? t(m.contaNavegador) : <>{account.mode === "browser" ? t(m.navegador) : t(m.direta)} · {t(m.parcela)}</>}</div>
                    </div>
                    <div className="text-right"><div className="text-[10px] text-mute">CPU</div><div className="tnum text-sm font-semibold text-fg">{cpuLabel(account.cpuPercent)}</div></div>
                    <div className="text-right"><div className="text-[10px] text-mute">{t(m.memoria)}</div><div className="tnum text-sm font-semibold text-fg">{memoryLabel(account.memoryMb)}</div></div>
                  </article>
                )) : (
                  <p className="rounded-well bg-tile px-3 py-3 text-sm text-mute">{t(m.aguardando)}</p>
                )}
              </section>
              {!measured && <p className="text-xs leading-relaxed text-mute">
                {t(m.nota)}
              </p>}
            </>
          ) : (
            <p className="py-10 text-center text-sm text-mute">{measured && snapshot ? t(m.nenhuma) : t(m.coletando)}</p>
          )}
        </div>
      </section>
    </div>
  );
}
