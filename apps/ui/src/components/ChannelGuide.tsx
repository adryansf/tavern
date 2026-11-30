import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, CircleHelp } from "lucide-react";
import { useState } from "react";
import { msgs, useT, type Msg } from "@/lib/i18n";

/**
 * Passo a passo para ligar o Discord (Central de notificações → Canais). O Telegram tem um assistente próprio (TelegramWizard).
 * Começa aberto enquanto o canal não está configurado; depois fica atrás de "Como configurar?".
 */
type Step = { title: Msg; detail?: Msg<{ configured: boolean }> };

const K = ({ children }: { children: React.ReactNode }) => <b className="font-semibold text-fg">{children}</b>;
const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="break-all rounded bg-raised px-1 py-0.5 font-mono text-[11px] text-fg">{children}</code>
);

const m = msgs({
  comoConfigurar: { pt: "Como configurar?", en: "How to set it up?", es: "¿Cómo configurarlo?" },
  passos: { pt: "{n} passos", en: "{n} steps", es: "{n} pasos" },
});

const DISCORD: Step[] = [
  {
    title: {
      pt: <>Abra o canal que vai receber os avisos</>,
      en: <>Open the channel that will get the alerts</>,
      es: <>Abre el canal que recibirá los avisos</>,
    },
    detail: {
      pt: (
        <>
          No Discord, em um servidor seu (ou onde você pode <K>Gerenciar webhooks</K>), passe o mouse no canal e clique na
          engrenagem <K>Editar canal</K>.
        </>
      ),
      en: (
        <>
          In Discord, on a server you own (or where you can <K>Manage Webhooks</K>), hover over the channel and click the
          <K> Edit Channel</K> gear.
        </>
      ),
      es: (
        <>
          En Discord, en un servidor tuyo (o donde puedas <K>Gestionar webhooks</K>), pasa el mouse por el canal y haz clic en
          el engranaje <K>Editar canal</K>.
        </>
      ),
    },
  },
  {
    title: { pt: <>Crie o webhook</>, en: <>Create the webhook</>, es: <>Crea el webhook</> },
    detail: {
      pt: (
        <>
          Vá em <K>Integrações</K> → <K>Webhooks</K> → <K>Novo webhook</K>. Pode dar um nome, como “Tavern”.
        </>
      ),
      en: (
        <>
          Go to <K>Integrations</K> → <K>Webhooks</K> → <K>New Webhook</K>. You can give it a name, like “Tavern”.
        </>
      ),
      es: (
        <>
          Ve a <K>Integraciones</K> → <K>Webhooks</K> → <K>Nuevo webhook</K>. Puedes darle un nombre, como “Tavern”.
        </>
      ),
    },
  },
  {
    title: { pt: <>Copie a URL</>, en: <>Copy the URL</>, es: <>Copia la URL</> },
    detail: {
      pt: (
        <>
          Clique no webhook criado e em <K>Copiar URL do webhook</K>. Ela começa com <Code>https://discord.com/api/webhooks/</Code>.
        </>
      ),
      en: (
        <>
          Click the webhook you created, then <K>Copy Webhook URL</K>. It starts with <Code>https://discord.com/api/webhooks/</Code>.
        </>
      ),
      es: (
        <>
          Haz clic en el webhook creado y en <K>Copiar URL de webhook</K>. Empieza con <Code>https://discord.com/api/webhooks/</Code>.
        </>
      ),
    },
  },
  {
    title: { pt: <>Cole aqui e salve</>, en: <>Paste it here and save</>, es: <>Pégala aquí y guarda</> },
    detail: {
      pt: ({ configured }) => (
        <>
          Clique em <K>{configured ? "Trocar webhook" : "Configurar Discord"}</K>, cole a URL e clique em <K>Salvar</K>. Enviamos uma mensagem de teste automaticamente para confirmar.
        </>
      ),
      en: ({ configured }) => (
        <>
          Click <K>{configured ? "Change webhook" : "Set up Discord"}</K>, paste the URL and click <K>Save</K>. We send a test message automatically to confirm.
        </>
      ),
      es: ({ configured }) => (
        <>
          Haz clic en <K>{configured ? "Cambiar webhook" : "Configurar Discord"}</K>, pega la URL y haz clic en <K>Guardar</K>. Enviamos un mensaje de prueba automáticamente para confirmar.
        </>
      ),
    },
  },
];

export function ChannelGuide({ defaultOpen, configured = false }: { defaultOpen: boolean; configured?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(defaultOpen);
  const steps = DISCORD;
  return (
    <div className="rounded-well border border-line">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-mute transition-colors hover:text-fg"
      >
        <CircleHelp className="size-3.5 shrink-0 text-brand" aria-hidden />
        <span className="flex-1">{t(m.comoConfigurar)} <span className="font-normal">· {t(m.passos, { n: steps.length })}</span></span>
        <ChevronDown className={`size-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <ol className="space-y-2.5 border-t border-line px-3 py-3">
              {steps.map((s, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="tnum flex size-5 shrink-0 items-center justify-center rounded-full bg-brand/15 text-[11px] font-bold text-brand">
                    {i + 1}
                  </span>
                  <div className="min-w-0 text-xs leading-relaxed">
                    <p className="font-semibold text-fg">{t(s.title)}</p>
                    {s.detail && <p className="text-mute">{t(s.detail, { configured })}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
