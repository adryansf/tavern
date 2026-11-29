import { AnimatePresence, motion } from "framer-motion";
import { Store, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ItemSprite, PokemonSprite, ShinyMark } from "@/components/Sprites";
import { Coin } from "@/components/ui";
import { actions } from "@/lib/actions";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { featuresApi, type MarketRules } from "@/lib/features";
import { liquidoVenda, PRECO_MIN, type Moeda } from "@/lib/marketFees";
import type { PokemonRow } from "@/lib/types";
import { fmtInt } from "@/lib/utils";
import { msgs, tr, useT } from "@/lib/i18n";

const m = msgs({
  naEquipe: { pt: "Está na equipe: tire da equipe antes.", en: "It's on the team: remove it from the team first.", es: "Está en el equipo: sácalo del equipo antes." },
  inicial: { pt: "O inicial não pode ser vendido.", en: "The starter can't be sold.", es: "El inicial no se puede vender." },
  colecao: { pt: "Está na Coleção: mova para o Depot antes.", en: "It's in the Collection: move it to the Depot first.", es: "Está en la Colección: muévelo al Depot antes." },
  expShare: { pt: "Segura um Exp. Share: tire o item antes.", en: "It's holding an Exp. Share: remove the item first.", es: "Lleva un Exp. Share: quítale el objeto antes." },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  coins: { pt: "coins", en: "gold", es: "oro" },
  vendidoNpc: { pt: "{name} vendido ao NPC.", en: "{name} sold to the NPC.", es: "{name} vendido al NPC." },
  vendaEnviada: {
    pt: "Venda de {name} enviada (o jogo ainda não confirmou).",
    en: "Sale of {name} sent (the game hasn't confirmed yet).",
    es: "Venta de {name} enviada (el juego aún no la confirmó).",
  },
  recusou: { pt: "O jogo recusou o anúncio.", en: "The game refused the listing.", es: "El juego rechazó el anuncio." },
  publicado: { pt: "Anúncio publicado.", en: "Listing posted.", es: "Anuncio publicado." },
  falha: { pt: "Falha ao enviar.", en: "Failed to send.", es: "Error al enviar." },
  pkLine: { pt: "Nv. {lv} · Poder {power} · IV {iv}", en: "Lv. {lv} · Power {power} · IV {iv}", es: "Nv. {lv} · Poder {power} · IV {iv}" },
  naMochila: { pt: "{n} na mochila", en: "{n} in the bag", es: "{n} en la mochila" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  comoVender: { pt: "Como vender", en: "How to sell", es: "Cómo vender" },
  anunciar: { pt: "Anunciar no mercado", en: "List on the market", es: "Anunciar en el mercado" },
  venderNpc: { pt: "Vender ao NPC", en: "Sell to the NPC", es: "Vender al NPC" },
  npcInfo: {
    pt: () => <>O NPC compra na hora pelo preço fixo da espécie (o mesmo do “Vender Depot”, só que só este Pokémon). Some da conta e{" "}<b className="text-danger">não pode ser desfeito</b>.</>,
    en: () => <>The NPC buys it instantly at the species' fixed price (same as “Sell Depot”, but only this Pokémon). It leaves the account and{" "}<b className="text-danger">can't be undone</b>.</>,
    es: () => <>El NPC lo compra al instante al precio fijo de la especie (el mismo de “Vender Depot”, pero solo este Pokémon). Desaparece de la cuenta y{" "}<b className="text-danger">no se puede deshacer</b>.</>,
  },
  preco: { pt: "Preço {un} (mín. {min})", en: "Price {un} (min {min})", es: "Precio {un} (mín. {min})" },
  porUnidade: { pt: "por unidade", en: "per unit", es: "por unidad" },
  qtd: { pt: "Quantidade (máx. {n})", en: "Quantity (max {n})", es: "Cantidad (máx. {n})" },
  dias: { pt: "Dias no mercado {range}", en: "Days on the market {range}", es: "Días en el mercado {range}" },
  taxa: { pt: "Taxa", en: "Fee", es: "Comisión" },
  recebe: { pt: "Você recebe", en: "You get", es: "Recibes" },
  estadia: { pt: "Estadia", en: "Listing fee", es: "Estadía" },
  stayCoins: { pt: "{n} coins", en: "{n} gold", es: "{n} oro" },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  enviando: { pt: "Enviando…", en: "Sending…", es: "Enviando…" },
  confirmar: { pt: "Confirmar?", en: "Confirm?", es: "¿Confirmar?" },
  anunciarPor: { pt: "Anunciar por {v} {moeda}", en: "List for {v} {moeda}", es: "Anunciar por {v} {moeda}" },
});

const EASE = [0.22, 1, 0.36, 1] as const;

export type SellTarget =
  | { kind: "pokemon"; pk: PokemonRow }
  | { kind: "item"; item: { id: number; name: string; icon?: string | null; qty: number } };

/** Por que esse Pokémon não pode ser vendido/anunciado agora (null = pode). */
export function sellBlocker(pk: PokemonRow): string | null {
  if (pk.active || pk.slot !== null) return tr(m.naEquipe);
  if (pk.starter) return tr(m.inicial);
  if (pk.inCollection) return tr(m.colecao);
  if (pk.xpShare) return tr(m.expShare);
  return null;
}

/**
 * Vender um Pokémon específico (ao NPC, na hora) ou anunciar um Pokémon/item no mercado.
 * Venda ao NPC e anúncio são ações reais no jogo: o botão final sempre pede um segundo clique.
 */
export function SellDialog({
  open,
  account,
  target,
  initialMode = "market",
  onClose,
  onDone,
}: {
  open: boolean;
  account: string;
  target: SellTarget | null;
  initialMode?: "market" | "npc";
  onClose: () => void;
  onDone?: (msg: string) => void;
}) {
  const t = useT();
  useHideDeckViews(open);
  const isPk = target?.kind === "pokemon";
  const [mode, setMode] = useState<"market" | "npc">(initialMode);
  const [rules, setRules] = useState<MarketRules | null>(null);
  const [moeda, setMoeda] = useState<Moeda>("orb");
  const [preco, setPreco] = useState(0);
  const [qtd, setQtd] = useState(1);
  const [dias, setDias] = useState(1);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(isPk ? initialMode : "market");
    setPreco(0);
    setQtd(1);
    setArmed(false);
    setError(null);
    let alive = true;
    featuresApi
      .view(account)
      .then((v) => {
        if (!alive) return;
        setRules(v.market);
        setDias(v.market.diasMin);
      })
      .catch(() => alive && setRules(null));
    return () => {
      alive = false;
    };
  }, [open, account, isPk, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  useEffect(() => setArmed(false), [mode, moeda, preco, qtd, dias]);

  if (!target) return null;
  const blocker = target.kind === "pokemon" ? sellBlocker(target.pk) : null;
  const tipo = target.kind;
  const maxQtd = target.kind === "item" ? target.item.qty : 1;
  const units = tipo === "item" ? qtd : 1;
  const min = rules ? (moeda === "orb" ? rules.precoMinOrb : rules.precoMinGold) : PRECO_MIN;
  const net = preco > 0 ? liquidoVenda(units, preco, moeda, tipo, rules?.taxaGoldPct ?? 15) : 0;
  const fee = units * preco - net;
  const stay = tipo === "pokemon" && rules ? rules.taxaDiaria * dias : 0;
  const diasOk = tipo === "item" || !rules || (dias >= rules.diasMin && dias <= rules.diasMax);
  const valid = mode === "npc" ? !blocker : !blocker && preco >= min && units >= 1 && units <= maxQtd && diasOk;
  const moedaLabel = moeda === "orb" ? t(m.gemas) : t(m.coins);

  const run = async () => {
    if (!armed) return setArmed(true);
    setBusy(true);
    setError(null);
    try {
      if (mode === "npc" && target.kind === "pokemon") {
        const r = await actions.sellPokemon(account, target.pk.id);
        onDone?.(r.confirmed ? t(m.vendidoNpc, { name: target.pk.name }) : t(m.vendaEnviada, { name: target.pk.name }));
      } else {
        const r = await featuresApi.createListing(
          account,
          target.kind === "item"
            ? { tipo: "item", itemId: target.item.id, qtd, preco, moeda }
            : { tipo: "pokemon", pokemonId: target.pk.id, qtd: 1, preco, moeda, dias },
        );
        if (!r.ok) throw new Error(r.error || t(m.recusou));
        onDone?.(r.descricao || t(m.publicado));
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t(m.falha));
      setArmed(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          onClick={() => !busy && onClose()}
          role="presentation"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sell-title"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.15 } }}
            transition={{ duration: 0.25, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
            className="dialog w-full max-w-md p-4 sm:p-5"
          >
            <div className="flex items-start gap-3">
              {target.kind === "pokemon" ? (
                <PokemonSprite looktype={target.pk.looktype} size={56} />
              ) : (
                <div className="grid size-14 place-items-center rounded-well bg-tile">
                  <ItemSprite icon={target.item.icon} size={36} alt="" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h2 id="sell-title" className="flex items-center gap-1.5 truncate text-lg font-bold leading-tight">
                  {target.kind === "pokemon" ? target.pk.name : target.item.name}
                  {target.kind === "pokemon" && target.pk.shiny && <ShinyMark />}
                </h2>
                <p className="text-sm text-mute">
                  {target.kind === "pokemon"
                    ? t(m.pkLine, { lv: fmtInt(target.pk.level), power: fmtInt(target.pk.power ?? 0), iv: target.pk.ivTotal })
                    : t(m.naMochila, { n: fmtInt(target.item.qty) })}
                </p>
              </div>
              <button className="btn p-1.5" aria-label={t(m.fechar)} onClick={onClose} disabled={busy}>
                <X size={16} />
              </button>
            </div>

            {isPk && (
              <div className="mt-4 grid grid-cols-2 gap-1 rounded-well bg-tile p-1" role="tablist" aria-label={t(m.comoVender)}>
                {(
                  [
                    { id: "market", label: m.anunciar, Icon: Store },
                    { id: "npc", label: m.venderNpc, Icon: Trash2 },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.id}
                    role="tab"
                    aria-selected={mode === o.id}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold transition-colors ${
                      mode === o.id ? "bg-raised text-fg" : "text-mute hover:text-fg"
                    }`}
                    onClick={() => setMode(o.id)}
                  >
                    <o.Icon size={14} />
                    {t(o.label)}
                  </button>
                ))}
              </div>
            )}

            {blocker ? (
              <p className="mt-4 rounded-well bg-warning/10 px-3 py-2 text-sm text-warning">{blocker}</p>
            ) : mode === "npc" ? (
              <p className="mt-4 text-sm leading-relaxed text-mute">
                {t(m.npcInfo)}
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="label flex flex-col gap-1 sm:col-span-2">
                  {t(m.preco, { un: tipo === "item" ? t(m.porUnidade) : "", min })}
                  <div className="flex gap-1.5">
                    <input
                      className="field flex-1"
                      type="number"
                      inputMode="numeric"
                      min={min}
                      value={preco || ""}
                      onChange={(e) => setPreco(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                      autoFocus
                    />
                    <div className="flex rounded-well bg-tile p-0.5">
                      {(["orb", "gold"] as const).map((c) => (
                        <button
                          key={c}
                          className={`flex items-center gap-1 rounded-lg px-2 text-sm font-semibold ${moeda === c ? "bg-raised text-fg" : "text-mute"}`}
                          onClick={() => setMoeda(c)}
                          aria-pressed={moeda === c}
                        >
                          <Coin kind={c === "orb" ? "gem" : "gold"} size={14} />
                          {c === "orb" ? t(m.gemas) : t(m.coins)}
                        </button>
                      ))}
                    </div>
                  </div>
                </label>
                {tipo === "item" ? (
                  <label className="label flex flex-col gap-1">
                    {t(m.qtd, { n: fmtInt(maxQtd) })}
                    <input
                      className="field"
                      type="number"
                      min={1}
                      max={maxQtd}
                      value={qtd}
                      onChange={(e) => setQtd(Math.min(maxQtd, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
                    />
                  </label>
                ) : (
                  <label className="label flex flex-col gap-1">
                    {t(m.dias, { range: rules ? `(${rules.diasMin}–${rules.diasMax})` : "" })}
                    <input
                      className="field"
                      type="number"
                      min={rules?.diasMin ?? 1}
                      max={rules?.diasMax ?? 30}
                      value={dias}
                      onChange={(e) => setDias(Math.floor(Number(e.target.value) || 1))}
                    />
                  </label>
                )}
                <div className="tile space-y-0.5 p-2.5 text-sm">
                  <div className="flex justify-between text-mute">
                    <span>{t(m.taxa)}</span>
                    <span className="tnum">−{fmtInt(fee)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>{t(m.recebe)}</span>
                    <span className="tnum inline-flex items-center gap-1">
                      <Coin kind={moeda === "orb" ? "gem" : "gold"} size={14} />
                      {fmtInt(net)}
                    </span>
                  </div>
                  {stay > 0 && (
                    <div className="flex justify-between text-xs text-mute">
                      <span>{t(m.estadia)}</span>
                      <span className="tnum">{t(m.stayCoins, { n: fmtInt(stay) })}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {error && <p className="mt-3 text-sm text-danger">{error}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button className="btn" onClick={onClose} disabled={busy}>
                {t(m.cancelar)}
              </button>
              <button
                className={`btn border-0 font-bold text-void ${mode === "npc" ? "bg-danger hover:bg-danger/85" : "bg-brand hover:bg-brand-hi"}`}
                disabled={!valid || busy}
                onClick={() => void run()}
              >
                {busy
                  ? t(m.enviando)
                  : armed
                    ? t(m.confirmar)
                    : mode === "npc"
                      ? t(m.venderNpc)
                      : t(m.anunciarPor, { v: fmtInt(units * preco), moeda: moedaLabel })}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
