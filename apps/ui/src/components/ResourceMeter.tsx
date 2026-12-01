import { Gauge } from "lucide-react";
import { cpuLabel, memoryLabel, useResourceSnapshot } from "@/lib/resources";
import { isDesktop } from "@/lib/transport";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  tip: {
    pt: "Tavern usa CPU {cpu} · RAM {ram}. A CPU é somada entre os núcleos e pode passar de 100%. Abrir a visão geral",
    en: "Tavern uses CPU {cpu} · RAM {ram}. CPU is summed across cores and can exceed 100%. Open the overview",
    es: "Tavern usa CPU {cpu} · RAM {ram}. La CPU se suma entre los núcleos y puede superar el 100 %. Abrir la vista general",
  },
});

/** Consumo do app inteiro no rodapé do menu lateral (só desktop). No trilho de ícones mostra só a RAM. */
export function ResourceMeter({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const app = useResourceSnapshot()?.app;
  if (!isDesktop() || !app) return null;
  const cpu = cpuLabel(app.cpuPercent);
  const ram = memoryLabel(app.memoryMb);
  const tip = t(m.tip, { cpu, ram });
  return (
    <button
      type="button"
      onClick={onOpen}
      title={tip}
      aria-label={tip}
      className="flex w-full items-center gap-2 rounded-lg text-left text-xs text-mute transition-colors hover:text-fg rail:w-auto rail:flex-col rail:gap-0.5"
    >
      <Gauge className="size-3.5 shrink-0" aria-hidden />
      <span className="tnum truncate rail:hidden">
        CPU <span className="font-semibold text-fg">{cpu}</span> · RAM <span className="font-semibold text-fg">{ram}</span>
      </span>
      <span className="tnum hidden text-[10px] font-semibold text-fg rail:inline">{ram}</span>
    </button>
  );
}
