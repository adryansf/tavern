import { AnimatePresence, motion } from "framer-motion";
import { Store, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Notice } from "@/components/SettingsView";
import { ItemSprite, PokemonSprite, ShinyMark } from "@/components/Sprites";
import { Coin } from "@/components/ui";
import { actions } from "@/lib/actions";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { featuresApi, type MarketRules } from "@/lib/features";
import { marketApi, type MarketItem } from "@/lib/market";
import { liquidoVenda, PRECO_MIN, type Moeda } from "@/lib/marketFees";
import type { PokemonRow } from "@/lib/types";
import { fmtInt } from "@/lib/utils";
import { msgs, tr, useT } from "@/lib/i18n";
import { useEscape } from "@/lib/escape";

const m = msgs({
  naEquipe: { pt: "Está na equipe: tire da equipe antes.", en: "It's on the team: remove it from the team first.", es: "Está en el equipo: sácalo del equipo antes." },
  inicial: { pt: "O inicial não pode ser vendido.", en: "The starter can't be sold.", es: "El inicial no se puede vender." },
  colecao: { pt: "Está na Coleção: mova para o Depot antes.", en: "It's in the Collection: move it to the Depot first.", es: "Está en la Colección: muévelo al Depot antes." },
  expShare: { pt: "Segura um Exp. Share: tire o item antes.", en: "It's holding an Exp. Share: remove the item first.", es: "Lleva un Exp. Share: quítale el objeto antes." },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  moeda: { pt: "Moeda", en: "Currency", es: "Moneda" },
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
  anunciarBtn: { pt: "Anunciar", en: "List", es: "Anunciar" },
  venderNpc: { pt: "Vender ao NPC", en: "Sell to the NPC", es: "Vender al NPC" },
  npcInfo: {
    pt: () => <>O NPC compra na hora pelo preço fixo da espécie (o mesmo do “Vender Depot”, só que só este Pokémon). Some da conta e{" "}<b className="text-danger">não pode ser desfeito</b>.</>,
    en: () => <>The NPC buys it instantly at the species' fixed price (same as “Sell Depot”, but only this Pokémon). It leaves the account and{" "}<b className="text-danger">can't be undone</b>.</>,
    es: () => <>El NPC lo compra al instante al precio fijo de la especie (el mismo de “Vender Depot”, pero solo este Pokémon). Desaparece de la cuenta y{" "}<b className="text-danger">no se puede deshacer</b>.</>,
  },
  preco: { pt: "Preço {un} (mín. {min})", en: "Price {un} (min {min})", es: "Precio {un} (mín. {min})" },
  porUnidade: { pt: "por unidade", en: "per unit", es: "por unidad" },
  menorAgora: { pt: "Menor agora: {v} {moeda}", en: "Lowest now: {v} {moeda}", es: "Más bajo ahora: {v} {moeda}" },
  media7d: { pt: "Média 7d: {v} {moeda}", en: "7d avg: {v} {moeda}", es: "Promedio 7d: {v} {moeda}" },
  usarMenor: { pt: "Usar menor", en: "Use lowest", es: "Usar el más bajo" },
  qtd: { pt: "Quantidade (máx. {n})", en: "Quantity (max {n})", es: "Cantidad (máx. {n})" },
  dias: { pt: "Dias no mercado {range}", en: "Days on the market {range}", es: "Días en el mercado {range}" },
  taxa: { pt: "Taxa", en: "Fee", es: "Comisión" },
  recebe: { pt: "Você recebe", en: "You get", es: "Recibes" },
  estadia: { pt: "Estadia", en: "Listing fee", es: "Estadía" },
  stayGold: { pt: "{n} Gold", en: "{n} Gold", es: "{n} Oro" },
  informePreco: {
    pt: "Informe um preço (mín. {min} {moeda}) para ver a taxa e o que você recebe.",
    en: "Enter a price (min {min} {moeda}) to see the fee and what you'll receive.",
    es: "Ingresa un precio (mín. {min} {moeda}) para ver la comisión y lo que recibes.",
  },
  precoMinErro: { pt: "Preço mínimo: {min} {moeda}.", en: "Minimum price: {min} {moeda}.", es: "Precio mínimo: {min} {moeda}." },
  qtdInvalida: { pt: "Informe uma quantidade entre 1 e {max}.", en: "Enter a quantity between 1 and {max}.", es: "Ingresa una cantidad entre 1 y {max}." },
  diasInvalido: { pt: "Informe entre {min} e {max} dias.", en: "Enter between {min} and {max} days.", es: "Ingresa entre {min} y {max} días." },
  gemasReal: {
    pt: "Gemas valem dinheiro real. Confira o preço e a quantidade antes de anunciar.",
    en: "Gems are worth real money. Check the price and quantity before listing.",
    es: "Las gemas valen dinero real. Revisa el precio y la cantidad antes de anunciar.",
  },
  confirmarItem: {
    pt: (v: { qtd: number; name: string; total: string; net: string; moeda: string }) => (
      <>Confirmar anúncio: <b>{v.qtd > 1 ? `${fmtInt(v.qtd)}× ` : ""}{v.name}</b> por <b className="tnum">{v.total} {v.moeda}</b> — você recebe <b className="tnum text-success">{v.net} {v.moeda}</b> após a taxa.</>
    ),
    en: (v: { qtd: number; name: string; total: string; net: string; moeda: string }) => (
      <>Confirm listing: <b>{v.qtd > 1 ? `${fmtInt(v.qtd)}× ` : ""}{v.name}</b> for <b className="tnum">{v.total} {v.moeda}</b> — you get <b className="tnum text-success">{v.net} {v.moeda}</b> after the fee.</>
    ),
    es: (v: { qtd: number; name: string; total: string; net: string; moeda: string }) => (
      <>Confirmar anuncio: <b>{v.qtd > 1 ? `${fmtInt(v.qtd)}× ` : ""}{v.name}</b> por <b className="tnum">{v.total} {v.moeda}</b> — recibes <b className="tnum text-success">{v.net} {v.moeda}</b> tras la comisión.</>
    ),
  },
  confirmarPk: {
    pt: (v: { name: string; total: string; net: string; moeda: string; dias: number }) => (
      <>Confirmar anúncio: <b>{v.name}</b> por <b className="tnum">{v.total} {v.moeda}</b> ({v.dias}d) — você recebe <b className="tnum text-success">{v.net} {v.moeda}</b> após a taxa.</>
    ),
    en: (v: { name: string; total: string; net: string; moeda: string; dias: number }) => (
      <>Confirm listing: <b>{v.name}</b> for <b className="tnum">{v.total} {v.moeda}</b> ({v.dias}d) — you get <b className="tnum text-success">{v.net} {v.moeda}</b> after the fee.</>
    ),
    es: (v: { name: string; total: string; net: string; moeda: string; dias: number }) => (
      <>Confirmar anuncio: <b>{v.name}</b> por <b className="tnum">{v.total} {v.moeda}</b> ({v.dias}d) — recibes <b className="tnum text-success">{v.net} {v.moeda}</b> tras la comisión.</>
    ),
  },
  confirmarEstadia: { pt: " Estadia cobrada: {n} Gold.", en: " Listing fee charged: {n} Gold.", es: " Estadía cobrada: {n} Oro." },
  confirmarNpc: {
    pt: (v: { name: string }) => <>Confirmar venda de <b>{v.name}</b> ao NPC? Esta ação <b className="text-danger">não pode ser desfeita</b>.</>,
    en: (v: { name: string }) => <>Confirm selling <b>{v.name}</b> to the NPC? This <b className="text-danger">can't be undone</b>.</>,
    es: (v: { name: string }) => <>¿Confirmar venta de <b>{v.name}</b> al NPC? Esta acción <b className="text-danger">no se puede deshacer</b>.</>,
  },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  enviando: { pt: "Enviando…", en: "Sending…", es: "Enviando…" },
  confirmarAnuncio: { pt: "Confirmar anúncio", en: "Confirm listing", es: "Confirmar anuncio" },
  confirmarVenda: { pt: "Confirmar venda", en: "Confirm sale", es: "Confirmar venta" },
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
  const [refItem, setRefItem] = useState<MarketItem | null>(null);
  const [moeda, setMoeda] = useState<Moeda>("orb");
  const [preco, setPreco] = useState(0);
  const [qtdText, setQtdText] = useState("1");
  const [diasText, setDiasText] = useState("1");
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const itemId = target?.kind === "item" ? target.item.id : null;

  useEffect(() => {
    if (!open) return;
    setMode(isPk ? initialMode : "market");
    setPreco(0);
    setQtdText("1");
    setDiasText("1");
    setRefItem(null);
    setArmed(false);
    setError(null);
    let alive = true;
    featuresApi
      .view(account)
      .then((v) => {
        if (!alive) return;
        setRules(v.market);
        setDiasText(String(v.market.diasMin));
      })
      .catch(() => alive && setRules(null));
    if (itemId != null) {
      marketApi
        .overview()
        .then((ov) => {
          if (!alive || !ov || !Array.isArray(ov.items)) return;
          setRefItem(ov.items.find((x) => x.id === itemId) ?? null);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [open, account, isPk, initialMode, itemId]);

  useEscape(() => !busy && onClose(), open);

  useEffect(() => setArmed(false), [mode, moeda, preco, qtdText, diasText]);

  if (!target) return null;
  const blocker = target.kind === "pokemon" ? sellBlocker(target.pk) : null;
  const tipo = target.kind;
  const maxQtd = target.kind === "item" ? target.item.qty : 1;
  const qtdNum = qtdText.trim() === "" ? 0 : Math.floor(Number(qtdText));
  const diasNum = diasText.trim() === "" ? 0 : Math.floor(Number(diasText));
  const units = tipo === "item" ? qtdNum : 1;
  const min = rules ? (moeda === "orb" ? rules.precoMinOrb : rules.precoMinGold) : PRECO_MIN;
  const diasMin = rules?.diasMin ?? 1;
  const diasMax = rules?.diasMax ?? 30;
  const net = preco > 0 && units > 0 ? liquidoVenda(units, preco, moeda, tipo, rules?.taxaGoldPct ?? 15) : 0;
  const fee = preco > 0 && units > 0 ? units * preco - net : 0;
  const stay = tipo === "pokemon" && rules && diasNum > 0 ? rules.taxaDiaria * diasNum : 0;
  const qtdOk = tipo === "pokemon" || (units >= 1 && units <= maxQtd);
  const diasOk = tipo === "item" || (diasNum >= diasMin && diasNum <= diasMax);
  const valid = mode === "npc" ? !blocker : !blocker && preco >= min && qtdOk && diasOk;
  const moedaLabel = moeda === "orb" ? t(m.gemas) : t(m.gold);
  const refMin = tipo === "item" && refItem ? (moeda === "orb" ? refItem.minOrb : refItem.minGold) : null;
  const refAvg = tipo === "item" && refItem ? (moeda === "orb" ? refItem.avgOrb : refItem.avgGold) : null;
  const showCalc = preco > 0 && units > 0;
  const itemName = target.kind === "pokemon" ? target.pk.name : target.item.name;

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
            ? { tipo: "item", itemId: target.item.id, qtd: units, preco, moeda }
            : { tipo: "pokemon", pokemonId: target.pk.id, qtd: 1, preco, moeda, dias: diasNum },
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

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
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
            className="dialog max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain p-4 sm:p-5"
          >
            <div className="flex items-start gap-3">
              {target.kind === "pokemon" ? (
                <PokemonSprite looktype={target.pk.looktype} size={56} />
              ) : (
                <div className="grid size-14 shrink-0 place-items-center rounded-well bg-tile">
                  <ItemSprite icon={target.item.icon} size={36} alt="" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h2 id="sell-title" className="flex items-center gap-1.5 truncate text-lg font-bold leading-tight">
                  <span className="truncate">{itemName}</span>
                  {target.kind === "pokemon" && target.pk.shiny && <ShinyMark />}
                </h2>
                <p className="text-sm text-mute">
                  {target.kind === "pokemon"
                    ? t(m.pkLine, { lv: fmtInt(target.pk.level), power: fmtInt(target.pk.power ?? 0), iv: target.pk.ivTotal })
                    : t(m.naMochila, { n: fmtInt(target.item.qty) })}
                </p>
              </div>
              <button type="button" className="btn shrink-0 p-1.5" aria-label={t(m.fechar)} onClick={onClose} disabled={busy}>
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
                    type="button"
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
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label htmlFor="sell-price" className="label">
                    {t(m.preco, { un: tipo === "item" ? t(m.porUnidade) : "", min })}
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      id="sell-price"
                      className="field min-w-0 w-full tnum sm:flex-1"
                      type="text"
                      inputMode="numeric"
                      value={preco ? String(preco) : ""}
                      onChange={(e) => setPreco(Math.max(0, Math.floor(Number(e.target.value.replace(/\D/g, "")) || 0)))}
                      autoFocus
                    />
                    <div className="flex shrink-0 rounded-well bg-tile p-0.5" role="group" aria-label={t(m.moeda)}>
                      {(["orb", "gold"] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold transition-colors sm:flex-none sm:py-1 ${moeda === c ? "bg-raised text-fg" : "text-mute hover:text-fg"}`}
                          onClick={() => setMoeda(c)}
                          aria-pressed={moeda === c}
                        >
                          <Coin kind={c === "orb" ? "gem" : "gold"} size={14} />
                          {c === "orb" ? t(m.gemas) : t(m.gold)}
                        </button>
                      ))}
                    </div>
                  </div>
                  {(refMin != null || refAvg != null) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-mute">
                      <span className="tnum flex flex-wrap items-center gap-x-2">
                        {refMin != null && <span>{t(m.menorAgora, { v: fmtInt(refMin), moeda: moedaLabel })}</span>}
                        {refAvg != null && <span>{t(m.media7d, { v: fmtInt(Math.round(refAvg)), moeda: moedaLabel })}</span>}
                      </span>
                      {refMin != null && (
                        <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setPreco(refMin)}>
                          {t(m.usarMenor)}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {tipo === "item" ? (
                  <label className="label flex flex-col gap-1">
                    {t(m.qtd, { n: fmtInt(maxQtd) })}
                    <input
                      className="field w-full min-w-0 tnum"
                      type="text"
                      inputMode="numeric"
                      value={qtdText}
                      onChange={(e) => setQtdText(e.target.value.replace(/\D/g, ""))}
                      onBlur={() => setQtdText(String(Math.min(maxQtd, Math.max(1, Math.floor(Number(qtdText) || 0) || 1))))}
                    />
                  </label>
                ) : (
                  <label className="label flex flex-col gap-1">
                    {t(m.dias, { range: rules ? `(${rules.diasMin}–${rules.diasMax})` : "" })}
                    <input
                      className="field w-full min-w-0 tnum"
                      type="text"
                      inputMode="numeric"
                      value={diasText}
                      onChange={(e) => setDiasText(e.target.value.replace(/\D/g, ""))}
                      onBlur={() => setDiasText(String(Math.min(diasMax, Math.max(diasMin, Math.floor(Number(diasText) || 0) || diasMin))))}
                    />
                  </label>
                )}

                {showCalc ? (
                  <div className="tile space-y-0.5 p-2.5 text-sm">
                    <div className="flex justify-between text-mute">
                      <span>{t(m.taxa)}</span>
                      <span className="tnum">−{fmtInt(fee)}</span>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <span>{t(m.recebe)}</span>
                      <span className="tnum inline-flex items-center gap-1 text-success">
                        <Coin kind={moeda === "orb" ? "gem" : "gold"} size={14} />
                        {fmtInt(net)}
                      </span>
                    </div>
                    {stay > 0 && (
                      <div className="flex justify-between text-xs text-mute">
                        <span>{t(m.estadia)}</span>
                        <span className="tnum">{t(m.stayGold, { n: fmtInt(stay) })}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="tile flex items-center p-2.5 text-xs leading-snug text-mute">
                    {t(m.informePreco, { min, moeda: moedaLabel })}
                  </p>
                )}

                {preco > 0 && preco < min && (
                  <p className="text-xs text-warning sm:col-span-2">{t(m.precoMinErro, { min, moeda: moedaLabel })}</p>
                )}
                {!qtdOk && (
                  <p className="text-xs text-warning sm:col-span-2">{t(m.qtdInvalida, { max: fmtInt(maxQtd) })}</p>
                )}
                {!diasOk && (
                  <p className="text-xs text-warning sm:col-span-2">{t(m.diasInvalido, { min: diasMin, max: diasMax })}</p>
                )}

                {moeda === "orb" && (
                  <div className="sm:col-span-2">
                    <Notice tone="warn">{t(m.gemasReal)}</Notice>
                  </div>
                )}
              </div>
            )}

            {armed && !blocker && (
              <div className="mt-4 rounded-well border border-brand/40 bg-brand/10 px-3 py-2.5 text-sm leading-snug text-fg" role="status">
                {mode === "npc" ? (
                  t(m.confirmarNpc, { name: itemName })
                ) : tipo === "item" ? (
                  t(m.confirmarItem, { qtd: units, name: itemName, total: fmtInt(units * preco), net: fmtInt(net), moeda: moedaLabel })
                ) : (
                  <>
                    {t(m.confirmarPk, { name: itemName, total: fmtInt(preco), net: fmtInt(net), moeda: moedaLabel, dias: diasNum })}
                    {stay > 0 ? t(m.confirmarEstadia, { n: fmtInt(stay) }) : ""}
                  </>
                )}
              </div>
            )}

            {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => (armed ? setArmed(false) : onClose())} disabled={busy}>
                {t(m.cancelar)}
              </button>
              <button
                type="button"
                className={`btn border-0 font-bold text-void ${mode === "npc" ? "bg-danger hover:bg-danger/85" : "bg-brand hover:bg-brand-hi"}`}
                disabled={!valid || busy}
                onClick={() => void run()}
              >
                {busy
                  ? t(m.enviando)
                  : armed
                    ? mode === "npc"
                      ? t(m.confirmarVenda)
                      : t(m.confirmarAnuncio)
                    : mode === "npc"
                      ? t(m.venderNpc)
                      : showCalc
                        ? t(m.anunciarPor, { v: fmtInt(units * preco), moeda: moedaLabel })
                        : t(m.anunciarBtn)}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
