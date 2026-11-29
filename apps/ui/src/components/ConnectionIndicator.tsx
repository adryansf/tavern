import { useEffect, useState } from "react";
import { useLink } from "@/lib/telemetry";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  aoVivo: { pt: "Ao vivo", en: "Live", es: "En vivo" },
  conectando: { pt: "Conectando", en: "Connecting", es: "Conectando" },
  reconectando: { pt: "Reconectando{n}", en: "Reconnecting{n}", es: "Reconectando{n}" },
  semDados: { pt: "Sem dados", en: "No data", es: "Sin datos" },
  atrasado: { pt: "Atrasado {s}s", en: "Delayed {s}s", es: "Con retraso {s}s" },
});

/** Saúde da ligação com o núcleo do app: Ao vivo (<5s) / Atrasado (≤15s) / Sem dados / Reconectando. */
export function ConnectionIndicator() {
  const t = useT();
  const link = useLink();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  const age = link.lastMessageAt ? (now - link.lastMessageAt) / 1000 : null;
  let dot = "bg-success";
  let text = t(m.aoVivo);
  if (link.state === "connecting") [dot, text] = ["bg-mute animate-pulse", t(m.conectando)];
  else if (link.state === "reconnecting")
    [dot, text] = ["bg-danger animate-pulse", t(m.reconectando, { n: link.attempts > 1 ? ` #${link.attempts}` : "" })];
  else if (age === null || age > 15) [dot, text] = ["bg-danger", t(m.semDados)];
  else if (age > 5) [dot, text] = ["bg-warning", t(m.atrasado, { s: Math.floor(age) })];

  return (
    <span
      className="inline-flex items-center gap-2 text-xs font-semibold text-fg sm:text-sm"
      title={text}
      role="status"
    >
      <span className={`size-2 rounded-full ${dot}`} />
      <span className="max-sm:sr-only rail:sr-only">{text}</span>
    </span>
  );
}
