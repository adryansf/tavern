/**
 * Aviso discreto no rodapé do menu lateral quando há versão nova: "pronta para instalar" (Reiniciar e atualizar) ou,
 * em instalações que não se atualizam sozinhas, "disponível" (Baixar, abre a página da versão no GitHub).
 * Fica no menu lateral porque as janelas do jogo cobrem a área principal, nunca o menu. Fechar esconde até a próxima
 * versão (ou a próxima abertura do app); a mesma ação continua em Configurações → Atualizações.
 */
import { Download, RefreshCw, X } from "lucide-react";
import { useState } from "react";
import { msgs, useT } from "@/lib/i18n";
import { updates, useUpdates } from "@/lib/updates";

const m = msgs({
  pronta: { pt: "Versão {v} pronta", en: "Version {v} is ready", es: "Versión {v} lista" },
  disponivel: { pt: "Nova versão {v} disponível", en: "New version {v} available", es: "Nueva versión {v} disponible" },
  reiniciar: { pt: "Reiniciar e atualizar", en: "Restart and update", es: "Reiniciar y actualizar" },
  baixar: { pt: "Baixar", en: "Download", es: "Descargar" },
  fechar: { pt: "Esconder aviso", en: "Hide notice", es: "Ocultar aviso" },
});

export function UpdateBanner({ variant = "sidebar" }: { variant?: "sidebar" | "full" } = {}) {
  const t = useT();
  const state = useUpdates();
  const [hidden, setHidden] = useState<string | null>(null);
  if (!state || !state.version) return null;
  const ready = state.status === "downloaded";
  const manual = state.status === "manual";
  if ((!ready && !manual) || hidden === `${state.status}:${state.version}`) return null;

  const text = ready ? t(m.pronta, { v: state.version }) : t(m.disponivel, { v: state.version });
  const action = ready ? t(m.reiniciar) : t(m.baixar);
  const run = () => void (ready ? updates.install() : updates.download());
  const Icon = ready ? RefreshCw : Download;
  const full = variant === "full";

  return (
    <div role="status" className="w-full">
      {/* Trilho de ícones: só o botão, com o texto no title. */}
      {!full && (
        <button
          type="button"
          onClick={run}
          title={`${text} · ${action}`}
          aria-label={`${text} · ${action}`}
          className="relative mx-auto hidden size-9 items-center justify-center rounded-lg bg-brand/10 text-brand hover:bg-brand/20 rail:flex"
        >
          <Icon className="size-4" aria-hidden />
          <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-brand" />
        </button>
      )}
      <div className={`flex items-start gap-2 rounded-lg bg-brand/10 px-3 py-2 text-xs ${full ? "" : "rail:hidden"}`}>
        <Icon className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-fg">{text}</p>
          <button type="button" onClick={run} className="mt-1 font-semibold text-brand underline-offset-2 hover:underline">
            {action}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setHidden(`${state.status}:${state.version}`)}
          title={t(m.fechar)}
          aria-label={t(m.fechar)}
          className="-mr-1 -mt-0.5 shrink-0 rounded p-0.5 text-mute hover:text-fg"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
