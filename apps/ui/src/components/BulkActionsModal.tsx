import { Crosshair, HeartPulse, Layers, Pause, Play, Sparkles } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { ConsolidateCoinsPanel } from "@/components/FeaturesTab";
import { Modal, Notice } from "@/components/SettingsView";
import { ConfirmDialog } from "@/components/ui";
import { actions, useHuntCatalog } from "@/lib/actions";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { syncBestHuntBeforeResume } from "@/lib/usePauseToggle";
import { msgs, tr, useT } from "@/lib/i18n";

const m = msgs({
  erroInesperado: { pt: "Erro inesperado", en: "Unexpected error", es: "Error inesperado" },
  titulo: { pt: "Ações em massa (modo eco)", en: "Bulk actions (echo mode)", es: "Acciones en masa (modo eco)" },
  emEsperaSuf: { pt: " · {n} em espera", en: " · {n} waiting", es: " · {n} en espera" },
  intro: {
    pt: (v: { online: number; paused: number; waiting: string; total: number }) => (
      <>
        Modo eco: envia o mesmo comando de uma só vez para todas as contas gerenciadas (
        <b className="text-fg">{v.online}</b> online · <b className="text-fg">{v.paused}</b> pausadas{v.waiting} ·{" "}
        <b className="text-fg">{v.total}</b> total).
      </>
    ),
    en: (v: { online: number; paused: number; waiting: string; total: number }) => (
      <>
        Echo mode: sends the same command to all managed accounts at once (
        <b className="text-fg">{v.online}</b> online · <b className="text-fg">{v.paused}</b> paused{v.waiting} ·{" "}
        <b className="text-fg">{v.total}</b> total).
      </>
    ),
    es: (v: { online: number; paused: number; waiting: string; total: number }) => (
      <>
        Modo eco: envía el mismo comando de una sola vez a todas las cuentas gestionadas (
        <b className="text-fg">{v.online}</b> en línea · <b className="text-fg">{v.paused}</b> pausadas{v.waiting} ·{" "}
        <b className="text-fg">{v.total}</b> en total).
      </>
    ),
  },
  nenhumaOnlineHint: {
    pt: "Nenhuma conta online: ações de Centro, equipar e trocar hunt ficam desativadas.",
    en: "No online account: Center, equip and hunt actions are disabled.",
    es: "Ninguna cuenta en línea: las acciones de Centro, equipar y cambiar hunt están desactivadas.",
  },
  confirmPausarTitulo: { pt: "Pausar todas as contas?", en: "Pause all accounts?", es: "¿Pausar todas las cuentas?" },
  confirmPausarMsg: {
    pt: "Todas as {n} contas vão ao Centro Pokémon e desconectam, sem tentar reconectar até você retomar.",
    en: "All {n} accounts will go to the Pokémon Center and disconnect, without trying to reconnect until you resume them.",
    es: "Todas las {n} cuentas irán al Centro Pokémon y se desconectarán, sin intentar reconectar hasta que las reanudes.",
  },
  controleGeral: { pt: "Controle geral", en: "General control", es: "Control general" },
  pausadas: {
    pt: "{n} conta(s) pausada(s) manualmente.",
    en: "{n} account(s) paused manually.",
    es: "{n} cuenta(s) pausada(s) manualmente.",
  },
  pausarTodas: { pt: "Pausar todas", en: "Pause all", es: "Pausar todas" },
  retomadas: { pt: "{n} conta(s) retomada(s).", en: "{n} account(s) resumed.", es: "{n} cuenta(s) reanudada(s)." },
  retomarTodas: { pt: "Retomar todas", en: "Resume all", es: "Reanudar todas" },
  nenhumaCentro: {
    pt: "Nenhuma conta pôde ir ao Centro agora (em combate ou offline).",
    en: "No account could go to the Center right now (in battle or offline).",
    es: "Ninguna cuenta pudo ir al Centro ahora (en combate o desconectada).",
  },
  puladas: {
    pt: " ({n} puladas por combate/offline)",
    en: " ({n} skipped for battle/offline)",
    es: " ({n} omitidas por combate/desconexión)",
  },
  enviadoCentro: { pt: "Enviado ao Centro: {list}{extra}.", en: "Sent to the Center: {list}{extra}.", es: "Enviadas al Centro: {list}{extra}." },
  curarCentro: { pt: "Curar no Centro (1×)", en: "Heal at the Center (1×)", es: "Curar en el Centro (1×)" },
  pocaoTodas: { pt: "Poção em todas", en: "Potion on all", es: "Poción en todas" },
  pocaoEquipada: { pt: "Poção equipada em: {list}.", en: "Potion equipped on: {list}.", es: "Poción equipada en: {list}." },
  nenhumaOnline: {
    pt: "Nenhuma conta online para equipar.",
    en: "No online account to equip.",
    es: "Ninguna cuenta en línea para equipar.",
  },
  equiparPocao: { pt: "Equipar poção em todas", en: "Equip potion on all", es: "Equipar poción en todas" },
  bolaTodas: { pt: "Pokébola em todas", en: "Poké Ball on all", es: "Poké Ball en todas" },
  bolaEquipada: { pt: "Bola equipada em: {list}.", en: "Ball equipped on: {list}.", es: "Ball equipada en: {list}." },
  equiparBola: { pt: "Equipar bola em todas", en: "Equip ball on all", es: "Equipar ball en todas" },
  trocarHunt: { pt: "Trocar hunt em todas", en: "Change hunt on all", es: "Cambiar hunt en todas" },
  filaAuto: {
    pt: "(usa fila automática se estiver em combate)",
    en: "(queues automatically if in battle)",
    es: "(usa cola automática si está en combate)",
  },
  selecione: { pt: "— Selecione uma hunt —", en: "— Select a hunt —", es: "— Selecciona una hunt —" },
  nivel: { pt: "Nv. {n}", en: "Lv. {n}", es: "Nv. {n}" },
  trocadasAgora: { pt: "trocadas agora: {list}", en: "changed now: {list}", es: "cambiadas ahora: {list}" },
  naFila: { pt: "na fila pós-combate: {list}", en: "queued after battle: {list}", es: "en cola tras el combate: {list}" },
  puladasL: { pt: "puladas: {list}", en: "skipped: {list}", es: "omitidas: {list}" },
  autoHuntOff: {
    pt: "Auto-Hunt desligado (hunt fixada): {list}",
    en: "Auto-Hunt off (hunt pinned): {list}",
    es: "Auto-Hunt desactivado (hunt fijada): {list}",
  },
  nenhumaElegivel: { pt: "Nenhuma conta elegível.", en: "No eligible account.", es: "Ninguna cuenta elegible." },
  aplicarHunt: { pt: "Aplicar hunt", en: "Apply hunt", es: "Aplicar hunt" },
});

const POTIONS = [
  { id: 70070, name: "Golden Potion" },
  { id: 204, name: "Ultimate Potion" },
  { id: 203, name: "Hyper Potion" },
  { id: 202, name: "Ultra Potion" },
  { id: 201, name: "Great Potion" },
  { id: 200, name: "Small Potion" },
];

const BALLS = [
  { id: 1, name: "Poké Ball" },
  { id: 2, name: "Great Ball" },
  { id: 3, name: "Super Ball" },
  { id: 4, name: "Ultra Ball" },
  { id: 5, name: "Beast Ball" },
];

const errMsg = (e: unknown) => (e instanceof Error ? e.message : tr(m.erroInesperado));

/** Ações em massa ("Modo Eco"): aplica pausas, Centro Pokémon, poção, bola ou hunt em todas as contas de uma vez. */
export function BulkActionsModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const { data: catalog } = useHuntCatalog(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "warn" | "error"; text: string } | null>(null);
  const [potionId, setPotionId] = useState(70070);
  const [ballId, setBallId] = useState(4);
  const [huntSlug, setHuntSlug] = useState("");
  const [confirmPauseAll, setConfirmPauseAll] = useState(false);

  const onlineCount = ids.filter((id) => accounts[id]?.status === "online").length;
  const pausedCount = ids.filter((id) => accounts[id]?.paused).length;
  const waitingCount = ids.filter((id) => accounts[id]?.status === "paused_cooldown" && !accounts[id]?.paused).length;

  const run = async (fn: () => Promise<{ tone: "ok" | "warn"; text: string }>) => {
    setBusy(true);
    setMsg(null);
    try {
      setMsg(await fn());
    } catch (e) {
      setMsg({ tone: "error", text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t(m.titulo)} onClose={onClose} wide>
      <p className="text-xs text-mute sm:text-sm">
        {t(m.intro, {
          online: onlineCount,
          paused: pausedCount,
          waiting: waitingCount > 0 ? t(m.emEsperaSuf, { n: waitingCount }) : "",
          total: ids.length,
        })}
      </p>
      {onlineCount === 0 && ids.length > 0 && (
        <p className="text-xs text-warning">{t(m.nenhumaOnlineHint)}</p>
      )}

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {/* Controle geral de pausa & Centro */}
      <div className="space-y-2.5 border-t border-line pt-4">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
          <Layers className="size-4 text-mute" aria-hidden />
          {t(m.controleGeral)}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || ids.length === 0}
            onClick={() => setConfirmPauseAll(true)}
            className="btn"
          >
            <Pause className="size-4" aria-hidden />
            {t(m.pausarTodas)}
          </button>
          <button
            type="button"
            disabled={busy || ids.length === 0}
            onClick={() =>
              void run(async () => {
                // Igual ao Retomar de uma conta: recalcula a #1 do Mapa das contas em Auto-Hunt antes de voltar.
                await Promise.all(ids.map((id) => syncBestHuntBeforeResume(id, accounts[id]?.automation)));
                const r = await actions.bulkPause(false);
                return { tone: "ok", text: t(m.retomadas, { n: r.count }) };
              })
            }
            className="btn"
          >
            <Play className="size-4 text-success" aria-hidden />
            {t(m.retomarTodas)}
          </button>
          <button
            type="button"
            disabled={busy || onlineCount === 0}
            onClick={() =>
              void run(async () => {
                const r = await actions.bulkCenter();
                if (r.sent.length === 0) {
                  return { tone: "warn", text: t(m.nenhumaCentro) };
                }
                const extra = r.skipped.length > 0 ? t(m.puladas, { n: r.skipped.length }) : "";
                return { tone: "ok", text: t(m.enviadoCentro, { list: r.sent.join(", "), extra }) };
              })
            }
            className="btn"
          >
            <HeartPulse className="size-4 text-danger" aria-hidden />
            {t(m.curarCentro)}
          </button>
        </div>
      </div>

      {/* Equipar Poção / Bola em todas */}
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <div className="space-y-2.5 border-t border-line pt-4">
          <label htmlFor="bulk-potion" className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <Sparkles className="size-4 text-mute" aria-hidden />
            {t(m.pocaoTodas)}
          </label>
          <select
            id="bulk-potion"
            className="field w-full text-sm"
            value={potionId}
            onChange={(e) => setPotionId(Number(e.target.value))}
          >
            {POTIONS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || onlineCount === 0}
            onClick={() =>
              void run(async () => {
                const r = await actions.bulkEquip("potion", potionId);
                return {
                  tone: r.updated.length > 0 ? "ok" : "warn",
                  text:
                    r.updated.length > 0
                      ? t(m.pocaoEquipada, { list: r.updated.join(", ") })
                      : t(m.nenhumaOnline),
                };
              })
            }
            className="btn w-full justify-center"
          >
            {t(m.equiparPocao)}
          </button>
        </div>

        <div className="space-y-2.5 border-t border-line pt-4">
          <label htmlFor="bulk-ball" className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <Sparkles className="size-4 text-mute" aria-hidden />
            {t(m.bolaTodas)}
          </label>
          <select
            id="bulk-ball"
            className="field w-full text-sm"
            value={ballId}
            onChange={(e) => setBallId(Number(e.target.value))}
          >
            {BALLS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || onlineCount === 0}
            onClick={() =>
              void run(async () => {
                const r = await actions.bulkEquip("ball", ballId);
                return {
                  tone: r.updated.length > 0 ? "ok" : "warn",
                  text:
                    r.updated.length > 0
                      ? t(m.bolaEquipada, { list: r.updated.join(", ") })
                      : t(m.nenhumaOnline),
                };
              })
            }
            className="btn w-full justify-center"
          >
            {t(m.equiparBola)}
          </button>
        </div>
      </div>

      {/* Trocar Hunt em todas */}
      {catalog && catalog.hunts.length > 0 && (
        <div className="space-y-2.5 border-t border-line pt-4">
          <label htmlFor="bulk-hunt" className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <Crosshair className="size-4 text-mute" aria-hidden />
            {t(m.trocarHunt)}
            <span className="font-normal text-mute">{t(m.filaAuto)}</span>
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              id="bulk-hunt"
              className="field flex-1 text-sm"
              value={huntSlug}
              onChange={(e) => setHuntSlug(e.target.value)}
            >
              <option value="">{t(m.selecione)}</option>
              {catalog.hunts.map((h) => (
                <option key={h.slug} value={h.slug}>
                  {h.nome} ({t(m.nivel, { n: h.nivel })} · {h.regiao || h.area})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !huntSlug || onlineCount === 0}
              onClick={() =>
                void run(async () => {
                  const r = await actions.bulkHunt(huntSlug);
                  const parts: string[] = [];
                  if (r.sent.length) parts.push(t(m.trocadasAgora, { list: r.sent.join(", ") }));
                  if (r.queued.length) parts.push(t(m.naFila, { list: r.queued.join(", ") }));
                  if (r.skipped.length) parts.push(t(m.puladasL, { list: r.skipped.join(", ") }));
                  if (r.autoHuntOff?.length) parts.push(t(m.autoHuntOff, { list: r.autoHuntOff.join(", ") }));
                  return {
                    tone: r.sent.length + r.queued.length > 0 ? "ok" : "warn",
                    text: parts.length ? parts.join(" · ") : t(m.nenhumaElegivel),
                  };
                })
              }
              data-active="true"
              className="btn"
            >
              {t(m.aplicarHunt)}
            </button>
          </div>
        </div>
      )}
      <div className="border-t border-line pt-4">
        <ConsolidateCoinsPanel />
      </div>
      {typeof document !== "undefined" &&
        createPortal(
          <ConfirmDialog
            open={confirmPauseAll}
            title={t(m.confirmPausarTitulo)}
            message={t(m.confirmPausarMsg, { n: ids.length })}
            confirmLabel={t(m.pausarTodas)}
            busy={busy}
            onCancel={() => !busy && setConfirmPauseAll(false)}
            onConfirm={() =>
              void run(async () => {
                const r = await actions.bulkPause(true);
                return { tone: "ok", text: t(m.pausadas, { n: r.count }) };
              }).then(() => setConfirmPauseAll(false))
            }
          />,
          document.body,
        )}
    </Modal>
  );
}
