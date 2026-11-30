import { Flag, HeartPulse, LifeBuoy, Play } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { OverflowMenu, type MenuItem } from "@/components/OverflowMenu";
import { ConfirmDialog } from "@/components/ui";
import { actions } from "@/lib/actions";
import { msgs, useT } from "@/lib/i18n";
import { useAccount } from "@/lib/telemetry";

const m = msgs({
  centro: { pt: "Centro", en: "Center", es: "Centro" },
  menuLabel: {
    pt: "Centro Pokémon de {nick}: curar a equipe ou abandonar a hunt",
    en: "{nick}'s Pokémon Center: heal the team or leave the hunt",
    es: "Centro Pokémon de {nick}: curar el equipo o abandonar la hunt",
  },
  irCurar: { pt: "Ir ao Centro e curar", en: "Go to the Center and heal", es: "Ir al Centro y curar" },
  irCurarHint: {
    pt: "Cura a equipe toda na Enfermeira Joy e volta para a hunt sozinho",
    en: "Nurse Joy heals the whole team, then the bot goes back to the hunt",
    es: "La Enfermera Joy cura todo el equipo y vuelve a la hunt solo",
  },
  curarAgora: { pt: "Curar a equipe agora", en: "Heal the team now", es: "Curar el equipo ahora" },
  curarAgoraHint: {
    pt: "A conta já está no Centro: pede a cura da equipe toda",
    en: "The account is already at the Center: asks to heal the whole team",
    es: "La cuenta ya está en el Centro: pide curar todo el equipo",
  },
  rope: { pt: "Escape Rope (×{n})", en: "Escape Rope (×{n})", es: "Escape Rope (×{n})" },
  ropeHint: {
    pt: "Vai ao Centro na hora, mesmo em combate, sem perder XP; cura e volta para a hunt",
    en: "Goes to the Center right away, even mid-fight, without losing XP; heals and returns to the hunt",
    es: "Va al Centro al instante, incluso en combate, sin perder XP; cura y vuelve a la hunt",
  },
  abandonar: { pt: "Desistir / sair da hunt", en: "Forfeit / leave the hunt", es: "Rendirse / salir de la hunt" },
  abandonarHint: {
    pt: "Desiste da hunt como no jogo (perde até 10% do XP do nível) e fica parada no Centro, curada, até você mandar voltar",
    en: "Forfeits the hunt like in the game (loses up to 10% of the level's XP) and stays at the Center, healed, until you send it back",
    es: "Se rinde en la hunt como en el juego (pierde hasta el 10% del XP del nivel) y se queda en el Centro, curada, hasta que la mandes volver",
  },
  confirmTitulo: { pt: "Desistir da hunt?", en: "Forfeit the hunt?", es: "¿Rendirse en la hunt?" },
  confirmTexto: {
    pt: "{nick} sai da hunt na hora e fica parada no Centro Pokémon, curada, até você mandar voltar.",
    en: "{nick} leaves the hunt right away and stays at the Pokémon Center, healed, until you send it back.",
    es: "{nick} sale de la hunt al instante y se queda en el Centro Pokémon, curada, hasta que la mandes volver.",
  },
  confirmAviso: {
    pt: "Aviso do jogo: desistir custa até 10% do XP do nível atual (0% no Boost dos Atrasados).",
    en: "Game warning: forfeiting costs up to 10% of the current level's XP (0% with the Latecomers Boost).",
    es: "Aviso del juego: rendirse cuesta hasta el 10% del XP del nivel actual (0% con el Boost de los Atrasados).",
  },
  confirmBotao: { pt: "Desistir e sair", en: "Forfeit and leave", es: "Rendirse y salir" },
  voltar: { pt: "Voltar para a hunt", en: "Back to the hunt", es: "Volver a la hunt" },
  voltarHint: {
    pt: "Sai do Centro e retoma a hunt configurada",
    en: "Leaves the Center and resumes the configured hunt",
    es: "Sale del Centro y retoma la hunt configurada",
  },
  offline: { pt: "A conta precisa estar online", en: "The account must be online", es: "La cuenta debe estar en línea" },
  pausadaNota: {
    pt: "A conta está pausada — retome para usar o Centro",
    en: "The account is paused — resume to use the Center",
    es: "La cuenta está pausada — reanuda para usar el Centro",
  },
  erro: { pt: "Não foi possível falar com o Centro.", en: "Couldn't reach the Center.", es: "No se pudo contactar con el Centro." },
});

/**
 * Atalho do Centro Pokémon no card da conta: curar a equipe (indo ao Centro ou já lá), Escape Rope e desistir/sair da
 * hunt como no jogo (`centro.desistir`, com perda de XP; fica parada no Centro, online, até "Voltar para a hunt").
 */
export function CenterControl({ accId, onError }: { accId: string; onError?: (msg: string | null) => void }) {
  const t = useT();
  const acc = useAccount(accId);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  if (!acc) return null;

  const online = acc.status === "online" && !acc.paused;
  const inCenter = !!acc.location?.inCenter;
  const ropes = acc.escapeRopes ?? 0;
  const disabled = busy || !online;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    onError?.(null);
    try {
      await fn();
    } catch (e) {
      onError?.(e instanceof Error ? e.message : t(m.erro));
    } finally {
      setBusy(false);
    }
  };

  const items: (MenuItem | false)[] = [
    !online && {
      kind: "custom" as const,
      key: "offline-note",
      render: () => (
        <div className="mb-1 rounded-md bg-warning/10 px-2.5 py-1.5 text-xs leading-snug text-warning">
          {acc.paused ? t(m.pausadaNota) : t(m.offline)}
        </div>
      ),
      native: [
        {
          icon: HeartPulse,
          label: acc.paused ? t(m.pausadaNota) : t(m.offline),
          disabled: true,
          onSelect: () => {},
        },
      ],
    },
    {
      icon: HeartPulse,
      label: inCenter ? t(m.curarAgora) : t(m.irCurar),
      hint: online ? (inCenter ? t(m.curarAgoraHint) : t(m.irCurarHint)) : t(m.offline),
      iconClass: "text-success",
      disabled,
      onSelect: () => void run(() => actions.goCenter(accId)),
    },
    !inCenter && ropes > 0 && {
      icon: LifeBuoy,
      label: t(m.rope, { n: ropes }),
      hint: t(m.ropeHint),
      disabled,
      onSelect: () => void run(() => actions.goCenter(accId, "rope")),
    },
    { kind: "separator", key: "sep" },
    acc.farmPaused
      ? {
          icon: Play,
          label: t(m.voltar),
          hint: t(m.voltarHint),
          iconClass: "text-success",
          disabled,
          onSelect: () => void run(() => actions.farmPause(accId, false)),
        }
      : !inCenter && {
          icon: Flag,
          label: t(m.abandonar),
          hint: online ? t(m.abandonarHint) : t(m.offline),
          iconClass: "text-danger",
          disabled,
          // Igual ao "Desistir" do jogo: sempre `centro.desistir` (com perda de XP), por isso sempre confirma.
          onSelect: () => setConfirmOpen(true),
        },
  ];

  return (
    <>
    <OverflowMenu
      items={items}
      align="start"
      label={t(m.menuLabel, { nick: acc.nick })}
      triggerClassName={`inline-flex min-h-7 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-medium leading-none sm:h-7 sm:flex-row sm:gap-1 sm:rounded-full sm:py-0 sm:text-xs transition-colors active:scale-95 disabled:opacity-50 ${
        acc.farmPaused ? "bg-brand/10 text-brand hover:bg-brand/15" : "text-mute hover:bg-raised hover:text-fg"
      } ${!online ? "opacity-75" : ""}`}
      trigger={
        <>
          <HeartPulse className={`size-3.5 ${online ? "text-success" : ""}`} aria-hidden />
          <span>{t(m.centro)}</span>
        </>
      }
    />
    {/* No body: o card tem transform (arrastar), que prenderia o diálogo dentro dele; os eventos não sobem para o card. */}
    {createPortal(
      <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        <ConfirmDialog
          open={confirmOpen}
          title={t(m.confirmTitulo)}
          busy={busy}
          confirmLabel={t(m.confirmBotao)}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() =>
            void run(() => actions.farmPause(accId, true, "forfeit")).then(() => setConfirmOpen(false))
          }
          message={
            <>
              <p>{t(m.confirmTexto, { nick: acc.nick })}</p>
              <p className="mt-2 rounded-well bg-danger/10 px-3 py-2 text-sm text-danger">{t(m.confirmAviso)}</p>
            </>
          }
        />
      </div>,
      document.body,
    )}
    </>
  );
}
