/**
 * Convite de privacidade na primeira abertura (só no app desktop, só se o build tem PostHog e/ou Sentry).
 *
 * LGPD: o consentimento é livre e informado. O convite descreve cada envio (o que vai, para onde e por quanto tempo) e
 * oferece duas respostas de mesmo peso: "Não permitir" e "Permitir" (que ativa os envios descritos). Recusar não limita
 * nada, e cada envio pode ser ligado ou desligado separadamente em Configurações → Privacidade. A escolha (inclusive a
 * recusa) fica registrada com a data e o convite não volta. Fechar sem escolher só adia: pergunta de novo na próxima abertura. O núcleo zera o registro
 * quando o projeto de destino muda, então o convite reaparece para um destino novo.
 */
import { AnimatePresence } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/SettingsView";
import { setRendererDiagnostics } from "@/lib/diagnostics";
import { msgs, useT } from "@/lib/i18n";
import type { PrivacyTelemetryState } from "@/lib/transport";

const m = msgs({
  titulo: { pt: "Ajude a melhorar o Tavern?", en: "Help improve Tavern?", es: "¿Ayudas a mejorar Tavern?" },
  intro: {
    pt: "Você pode enviar, de forma opcional, estatísticas gerais de uso e relatórios técnicos de erros. Nada disso inclui suas contas, nick, credenciais ou dados do jogo, e recusar não limita nenhum recurso.",
    en: "You can optionally send general usage statistics and technical error reports. None of this includes your accounts, nickname, credentials or game data, and saying no doesn't limit any feature.",
    es: "Puedes enviar, de forma opcional, estadísticas generales de uso e informes técnicos de errores. Nada de esto incluye tus cuentas, apodo, credenciales ni datos del juego, y rechazar no limita ninguna función.",
  },
  analytics: { pt: "Estatísticas de uso (PostHog)", en: "Usage analytics (PostHog)", es: "Estadísticas de uso (PostHog)" },
  analyticsDesc: {
    pt: "Abertura do app, atividade diária, versão e sistema, com um identificador aleatório. Guardado até 1 ano.",
    en: "App opens, daily activity, version and system, with a random identifier. Kept for up to 1 year.",
    es: "Apertura de la app, actividad diaria, versión y sistema, con un identificador aleatorio. Se guarda hasta 1 año.",
  },
  diagnostics: { pt: "Relatórios de erros (Sentry)", en: "Error reports (Sentry)", es: "Informes de errores (Sentry)" },
  diagnosticsDesc: {
    pt: "Tipo e localização técnica de falhas, sem mensagens nem dados locais. Guardado até 30 dias.",
    en: "Type and technical location of crashes, without messages or local data. Kept for up to 30 days.",
    es: "Tipo y ubicación técnica de fallos, sin mensajes ni datos locales. Se guarda hasta 30 días.",
  },
  eua: {
    pt: "Os serviços guardam os dados nos Estados Unidos, com o IP descartado. Ao clicar em Permitir, você consente com esses envios. Dá para ligar ou desligar cada um separadamente quando quiser em Configurações → Privacidade.",
    en: "The services store the data in the United States, with the IP address discarded. By clicking Allow you consent to these transfers. You can turn each one on or off separately anytime in Settings → Privacy.",
    es: "Los servicios guardan los datos en los Estados Unidos, con la IP descartada. Al hacer clic en Permitir, consientes estos envíos. Puedes activar o desactivar cada uno por separado cuando quieras en Configuración → Privacidad.",
  },
  avisoCompleto: { pt: "Ler o aviso de privacidade completo", en: "Read the full privacy notice", es: "Leer el aviso de privacidad completo" },
  naoPermitir: { pt: "Não permitir", en: "Don't allow", es: "No permitir" },
  permitir: { pt: "Permitir", en: "Allow", es: "Permitir" },
  falha: { pt: "Não foi possível salvar sua escolha.", en: "Could not save your choice.", es: "No se pudo guardar tu elección." },
});

export function PrivacyPrompt({ onOpenSettings, onResolved }: { onOpenSettings: () => void; onResolved?: () => void }) {
  const t = useT();
  const [state, setState] = useState<PrivacyTelemetryState | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const resolvedRef = useRef(false);

  const resolve = () => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    onResolved?.();
  };

  useEffect(() => {
    let alive = true;
    if (!window.tavern?.privacy) {
      resolve();
      return;
    }
    void window.tavern.privacy
      .get()
      .then((s) => {
        if (!alive) return;
        if (!s) {
          resolve();
          return;
        }
        setState(s);
        const need = (s.analyticsAvailable || s.diagnosticsAvailable) && s.consentUpdatedAt === null;
        setOpen(need);
        if (!need) resolve();
      })
      .catch(() => {
        if (alive) resolve();
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (choices: { analytics: boolean; diagnostics: boolean }) => {
    if (!window.tavern?.privacy || busy) return;
    setBusy(true);
    setError(false);
    try {
      const next = await window.tavern.privacy.update(choices);
      if (!next) throw new Error("privacy settings unavailable");
      await setRendererDiagnostics(next.diagnosticsAvailable && next.choices.diagnostics);
      setOpen(false);
      resolve();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && state && (
        <Modal
          title={t(m.titulo)}
          onClose={() => {
            if (busy) return;
            setOpen(false);
            resolve();
          }}
        >
          <p className="text-sm leading-relaxed text-mute">{t(m.intro)}</p>
          <ul className="space-y-3">
            {state.analyticsAvailable && (
              <li>
                <p className="text-sm font-semibold text-fg">{t(m.analytics)}</p>
                <p className="mt-0.5 text-xs text-mute">{t(m.analyticsDesc)}</p>
              </li>
            )}
            {state.diagnosticsAvailable && (
              <li>
                <p className="text-sm font-semibold text-fg">{t(m.diagnostics)}</p>
                <p className="mt-0.5 text-xs text-mute">{t(m.diagnosticsDesc)}</p>
              </li>
            )}
          </ul>
          <p className="text-xs leading-relaxed text-mute">{t(m.eua)}</p>
          <button
            type="button"
            className="text-left text-sm text-brand underline"
            onClick={() => {
              setOpen(false);
              onOpenSettings();
            }}
          >
            {t(m.avisoCompleto)}
          </button>
          {error && <p className="text-sm text-danger">{t(m.falha)}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn" disabled={busy} onClick={() => void save({ analytics: false, diagnostics: false })}>
              {t(m.naoPermitir)}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void save({ analytics: state.analyticsAvailable, diagnostics: state.diagnosticsAvailable })}
            >
              {t(m.permitir)}
            </button>
          </div>
        </Modal>
      )}
    </AnimatePresence>
  );
}
