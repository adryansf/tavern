import { AnimatePresence, motion } from "framer-motion";
import { Plus, Search, Star, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { PokemonSelos } from "@/components/PokemonSelos";
import { PokemonSprite, ShinyMark } from "@/components/Sprites";
import { actions } from "@/lib/actions";
import { usePokemons } from "@/lib/api";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { accountNumber, useSheet } from "@/lib/sheet";
import { useAccountsMap } from "@/lib/telemetry";
import type { PokemonRow, TeamPokemon } from "@/lib/types";
import { fmtInt, fmtShort } from "@/lib/utils";
import { msgs, useT } from "@/lib/i18n";
import { useEscape } from "@/lib/escape";
import { useScrollLock } from "@/lib/scrollLock";

const M = msgs({
  aguardando: { pt: "{done} (aguardando o jogo confirmar)", en: "{done} (waiting for the game to confirm)", es: "{done} (esperando que el juego confirme)" },
  falha: { pt: "Falha ao enviar.", en: "Failed to send.", es: "Error al enviar." },
  entrouLugar: { pt: "{a} entrou no lugar de {b}.", en: "{a} replaced {b}.", es: "{a} entró en lugar de {b}." },
  entrouEquipe: { pt: "{a} entrou na equipe.", en: "{a} joined the team.", es: "{a} entró al equipo." },
  equipe: { pt: "Equipe", en: "Team", es: "Equipo" },
  offline: { pt: "Conta offline: só visualização.", en: "Account offline: view only.", es: "Cuenta offline: solo visualización." },
  ativo: { pt: "Ativo", en: "Active", es: "Activo" },
  verFicha: { pt: "Ver ficha", en: "View details", es: "Ver ficha" },
  nv: { pt: "Nv. {n}", en: "Lv. {n}", es: "Nv. {n}" },
  deixarAtivo: { pt: "Deixar {nome} ativo", en: "Make {nome} active", es: "Dejar a {nome} activo" },
  agoraAtivo: { pt: "{nome} agora é o ativo.", en: "{nome} is now active.", es: "{nome} ahora es el activo." },
  ativar: { pt: "Ativar", en: "Activate", es: "Activar" },
  trocarPorOutro: { pt: "Trocar {nome} por outro", en: "Swap {nome} for another", es: "Cambiar a {nome} por otro" },
  trocar: { pt: "Trocar", en: "Swap", es: "Cambiar" },
  tirarDa: { pt: "Tirar {nome} da equipe", en: "Remove {nome} from the team", es: "Sacar a {nome} del equipo" },
  saiu: { pt: "{nome} saiu da equipe.", en: "{nome} left the team.", es: "{nome} salió del equipo." },
  tirar: { pt: "Tirar", en: "Remove", es: "Sacar" },
  slotVazio: { pt: "Slot {n} vazio", en: "Slot {n} empty", es: "Slot {n} vacío" },
  adicionar: { pt: "Adicionar", en: "Add", es: "Añadir" },
  enviando: { pt: "Enviando ao jogo…", en: "Sending to the game…", es: "Enviando al juego…" },
  trocarPor: { pt: "Trocar {nome} por…", en: "Swap {nome} for…", es: "Cambiar a {nome} por…" },
  adicionarSlot: { pt: "Adicionar no slot {n}", en: "Add to slot {n}", es: "Añadir al slot {n}" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  nomeOuTipo: { pt: "Nome ou tipo", en: "Name or type", es: "Nombre o tipo" },
  todos: { pt: "Todos", en: "All", es: "Todos" },
  depot: { pt: "Depot", en: "Depot", es: "Depot" },
  colecao: { pt: "Coleção", en: "Collection", es: "Colección" },
  carregando: { pt: "Carregando Pokémon…", en: "Loading Pokémon…", es: "Cargando Pokémon…" },
  naoDeu: { pt: "Não deu para carregar ({e}).", en: "Couldn't load ({e}).", es: "No se pudo cargar ({e})." },
  nenhum: {
    pt: "Nenhum Pokémon fora da equipe com esse filtro.",
    en: "No Pokémon outside the team match this filter.",
    es: "Ningún Pokémon fuera del equipo con ese filtro.",
  },
});

const EASE = [0.22, 1, 0.36, 1] as const;
export const TEAM_SIZE = 5;

export const hpColor = (pct: number) => (pct > 50 ? "#5fd6a4" : pct > 20 ? "#ffc857" : "#ff7a59");

/** Os 5 slots da equipe na ordem do jogo; membro sem slot conhecido ocupa o primeiro vazio. */
export function teamSlots(team: TeamPokemon[] | undefined): (TeamPokemon | null)[] {
  const slots: (TeamPokemon | null)[] = Array(TEAM_SIZE).fill(null);
  const loose: TeamPokemon[] = [];
  for (const m of team ?? []) {
    if (m.slot != null && m.slot >= 0 && m.slot < TEAM_SIZE && !slots[m.slot]) slots[m.slot] = m;
    else loose.push(m);
  }
  for (const m of loose) {
    const i = slots.indexOf(null);
    if (i >= 0) slots[i] = m;
  }
  return slots;
}

type Picking = { slot: number; replace: TeamPokemon | null } | null;

/**
 * Gerenciar a equipe de uma conta: ativar, trocar por outro do Depot/Coleção, tirar e adicionar em slot vazio.
 * As mudanças vão direto para o jogo (`team.move` / `team.active`); a tela acompanha pelo snapshot ao vivo.
 */
export function TeamManager({ accId }: { accId: string }) {
  const t = useT();
  const acc = useAccountsMap()[accId];
  const online = acc?.status === "online";
  const slots = teamSlots(acc?.team);
  const filled = slots.filter(Boolean).length;
  const openSheet = useSheet();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [picking, setPicking] = useState<Picking>(null);

  const run = async (key: string, fn: () => Promise<{ confirmed?: boolean }>, done: string) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ ok: true, text: r.confirmed === false ? t(M.aguardando, { done }) : done });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : t(M.falha) });
    } finally {
      setBusy(null);
    }
  };

  const onPick = (p: PokemonRow) => {
    const pk = picking;
    setPicking(null);
    if (!pk) return;
    if (pk.replace?.id) void run(`swap:${pk.slot}`, () => actions.swapTeam(accId, pk.replace!.id!, p.id), t(M.entrouLugar, { a: p.name, b: pk.replace.name }));
    else void run(`add:${pk.slot}`, () => actions.moveTeam(accId, p.id, pk.slot), t(M.entrouEquipe, { a: p.name }));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-[15px] font-bold text-fg">
          {t(M.equipe)} <span className="tnum font-sans text-sm font-normal text-mute">{filled}/{TEAM_SIZE}</span>
        </h3>
        {!online && <span className="text-xs text-warning">{t(M.offline)}</span>}
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {slots.map((m, slot) =>
          m ? (
            <li
              key={`s${slot}-${m.id}`}
              className={`relative flex flex-col items-center rounded-well border p-2.5 text-center transition-colors ${
                m.active ? "border-brand/60 bg-brand/10" : "border-line bg-tile"
              }`}
            >
              {m.active && (
                <span className="absolute left-2 top-2 inline-flex items-center gap-0.5 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold leading-none text-void">
                  <Star size={9} fill="currentColor" /> {t(M.ativo)}
                </span>
              )}
              <span className="tnum absolute right-2 top-2 text-[10px] text-mute">#{slot + 1}</span>
              <button
                type="button"
                className="mt-2 grid size-16 place-items-center rounded-full bg-void/50"
                disabled={!m.id}
                title={t(M.verFicha)}
                onClick={(e) => m.id && openSheet({ kind: "own", account: accountNumber(accId), id: m.id }, e.currentTarget)}
              >
                <PokemonSprite looktype={m.looktype} species={m.speciesId} size={56} shiny={m.shiny} />
              </button>
              <div className="mt-1.5 flex max-w-full items-center gap-1 text-sm font-semibold">
                <span className="truncate">{m.name}</span>
                {m.shiny && <ShinyMark />}
              </div>
              <div className="tnum text-xs text-mute">{t(M.nv, { n: fmtShort(m.level) })}{m.ivTotal != null ? ` · IV ${m.ivTotal}` : ""}</div>
              <HpBar hp={m.hp} max={m.maxHp} className="mt-1.5 w-full" />
              <div className="mt-2 flex w-full gap-1">
                {!m.active && (
                  <IconBtn
                    label={t(M.deixarAtivo, { nome: m.name })}
                    disabled={!online || !!busy || !m.id}
                    onClick={() => void run(`active:${m.id}`, () => actions.setActivePokemon(accId, m.id!), t(M.agoraAtivo, { nome: m.name }))}
                  >
                    {t(M.ativar)}
                  </IconBtn>
                )}
                <IconBtn label={t(M.trocarPorOutro, { nome: m.name })} disabled={!online || !!busy || !m.id} onClick={() => setPicking({ slot, replace: m })}>
                  {t(M.trocar)}
                </IconBtn>
                <IconBtn
                  label={t(M.tirarDa, { nome: m.name })}
                  danger
                  disabled={!online || !!busy || !m.id || filled <= 1}
                  onClick={() => void run(`rm:${m.id}`, () => actions.moveTeam(accId, m.id!, null), t(M.saiu, { nome: m.name }))}
                >
                  {t(M.tirar)}
                </IconBtn>
              </div>
            </li>
          ) : (
            <li key={`e${slot}`}>
              <button
                type="button"
                disabled={!online || !!busy}
                onClick={() => setPicking({ slot, replace: null })}
                className="flex h-full min-h-[11.5rem] w-full flex-col items-center justify-center gap-1.5 rounded-well border border-dashed border-line-strong text-sm text-mute transition-colors hover:border-brand hover:text-brand disabled:opacity-50 disabled:hover:border-line-strong disabled:hover:text-mute"
              >
                <Plus size={20} />
                {t(M.slotVazio, { n: slot + 1 })}
                <span className="text-xs">{t(M.adicionar)}</span>
              </button>
            </li>
          ),
        )}
      </ol>

      <AnimatePresence>
        {(msg || busy) && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={`text-sm ${busy ? "text-mute" : msg?.ok ? "text-success" : "text-danger"}`}
            role="status"
          >
            {busy ? t(M.enviando) : msg?.text}
          </motion.p>
        )}
      </AnimatePresence>

      <PokemonPicker
        open={!!picking}
        accId={accId}
        title={picking?.replace ? t(M.trocarPor, { nome: picking.replace.name }) : t(M.adicionarSlot, { n: (picking?.slot ?? 0) + 1 })}
        onPick={onPick}
        onClose={() => setPicking(null)}
      />
    </div>
  );
}

export function HpBar({ hp, max, className = "" }: { hp: number; max: number; className?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (hp / max) * 100)) : 0;
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-void ${className}`} title={`HP ${fmtShort(hp)}/${fmtShort(max)} (${Math.round(pct)}%)`}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: hpColor(pct) }} />
    </div>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-7 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg bg-surface px-1 text-[11px] font-semibold text-mute transition-colors disabled:opacity-40 ${
        danger ? "hover:bg-danger/15 hover:text-danger" : "hover:bg-raised hover:text-brand"
      }`}
    >
      {children}
    </button>
  );
}

/** Escolher um Pokémon de fora da equipe (Depot ou Coleção) da conta. */
export function PokemonPicker({
  open,
  accId,
  title,
  onPick,
  onClose,
}: {
  open: boolean;
  accId: string;
  title: string;
  onPick: (p: PokemonRow) => void;
  onClose: () => void;
}) {
  const t = useT();
  useHideDeckViews(open);
  useScrollLock(open);
  useEscape(onClose, open);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    return () => {
      const prev = prevFocusRef.current;
      if (prev && prev.isConnected) prev.focus();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-6 backdrop-blur-sm sm:pt-12"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          onClick={onClose}
          role="presentation"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.15 } }}
            transition={{ duration: 0.25, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
            className="dialog flex max-h-[85vh] w-full max-w-lg flex-col p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="truncate text-lg font-bold">{title}</h2>
              <button className="btn p-1.5" aria-label={t(M.fechar)} onClick={onClose}>
                <X size={16} />
              </button>
            </div>
            <PickerList accId={accId} onPick={onPick} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Lista com busca: só monta (e só busca /api/pokemons) com o seletor aberto. */
function PickerList({ accId, onPick }: { accId: string; onPick: (p: PokemonRow) => void }) {
  const tl = useT();
  const { rows, error } = usePokemons(accId, 0);
  const [q, setQ] = useState("");
  const [where, setWhere] = useState<"all" | "depot" | "colecao">("all");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? [])
      .filter((p) => p.slot === null && !p.active)
      .filter((p) => where === "all" || (where === "colecao" ? p.inCollection : !p.inCollection))
      .filter((p) => !s || p.name.toLowerCase().includes(s) || p.types.some((t) => t.toLowerCase().includes(s)))
      .sort((a, b) => (b.power ?? 0) - (a.power ?? 0))
      .slice(0, 120);
  }, [rows, q, where]);

  return (
    <>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <label className="relative flex-1">
                <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
                <input className="field w-full pl-8" placeholder={tl(M.nomeOuTipo)} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
              </label>
              <div className="flex rounded-well bg-tile p-0.5 text-sm">
                {(
                  [
                    ["all", M.todos],
                    ["depot", M.depot],
                    ["colecao", M.colecao],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    className={`flex-1 rounded-lg px-2.5 py-1 font-semibold ${where === id ? "bg-raised text-fg" : "text-mute"}`}
                    aria-pressed={where === id}
                    onClick={() => setWhere(id)}
                  >
                    {tl(label)}
                  </button>
                ))}
              </div>
            </div>
            <div className="-mx-1 mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1">
              {!rows && !error && <p className="py-8 text-center text-sm text-mute">{tl(M.carregando)}</p>}
              {error && !rows && <p className="py-8 text-center text-sm text-danger">{tl(M.naoDeu, { e: error })}</p>}
              {rows && list.length === 0 && <p className="py-8 text-center text-sm text-mute">{tl(M.nenhum)}</p>}
              <ul className="space-y-1">
                {list.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onPick(p)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-tile"
                    >
                      <PokemonSprite looktype={p.looktype} size={44} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 text-sm font-semibold">
                          <span className="truncate">{p.name}</span>
                          {p.shiny && <ShinyMark />}
                          <span className={`ml-1 shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${p.inCollection ? "bg-info/10 text-info" : "bg-surface text-mute"}`}>
                            {p.inCollection ? tl(M.colecao) : tl(M.depot)}
                          </span>
                        </div>
                        <PokemonSelos pk={p} compact className="mt-0.5" />
                      </div>
                      <div className="tnum text-right text-xs text-mute">
                        <div className="text-sm font-semibold text-fg">⚔ {fmtShort(p.power ?? 0)}</div>
                        {tl(M.nv, { n: fmtInt(p.level) })}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
    </>
  );
}
