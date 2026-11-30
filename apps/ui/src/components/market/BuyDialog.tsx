import { useState } from "react";
import { Modal, Notice } from "@/components/SettingsView";
import { PokemonSprite, ShinyMark, lookOf } from "@/components/Sprites";
import { type BuyResult, type Listing, marketApi } from "@/lib/market";
import { useSheet } from "@/lib/sheet";
import { fmtInt, fmtShort } from "@/lib/utils";
import { Money, errMsg, useOnlineAccounts } from "./shared";
import { type StrMsg, msgs, useT } from "@/lib/i18n";

const RESULT_TEXT: Record<BuyResult["status"], { tone: "ok" | "warn" | "error"; text: StrMsg }> = {
  comprado: { tone: "ok", text: { pt: "Compra feita!", en: "Purchase complete!", es: "¡Compra hecha!" } },
  perdeu_sorteio: {
    tone: "warn",
    text: {
      pt: "Mais de um jogador tentou comprar ao mesmo tempo e você perdeu o sorteio. Nada foi cobrado.",
      en: "More than one player tried to buy at the same time and you lost the draw. You weren't charged.",
      es: "Más de un jugador intentó comprar al mismo tiempo y perdiste el sorteo. No se te cobró nada.",
    },
  },
  recusado: { tone: "error", text: { pt: "O jogo recusou a compra.", en: "The game refused the purchase.", es: "El juego rechazó la compra." } },
  timeout: {
    tone: "error",
    text: {
      pt: "O jogo não respondeu. Confira o saldo e o anúncio antes de tentar de novo.",
      en: "The game didn't respond. Check your balance and the listing before trying again.",
      es: "El juego no respondió. Revisa el saldo y el anuncio antes de intentarlo de nuevo.",
    },
  },
};

const m = msgs({
  comprar: { pt: "Comprar {name}", en: "Buy {name}", es: "Comprar {name}" },
  vendedor: { pt: "Vendedor:", en: "Seller:", es: "Vendedor:" },
  precoUn: { pt: "Preço por unidade:", en: "Price per unit:", es: "Precio por unidad:" },
  ficha: { pt: "Ver ficha completa", en: "View full sheet", es: "Ver ficha completa" },
  semConta: { pt: "Nenhuma conta online para comprar.", en: "No accounts online to buy with.", es: "Ninguna cuenta en línea para comprar." },
  contaCompra: { pt: "Conta que compra", en: "Buying account", es: "Cuenta que compra" },
  qtd: { pt: "Quantidade (máx. {n})", en: "Quantity (max {n})", es: "Cantidad (máx. {n})" },
  qtdInvalida: { pt: "Informe uma quantidade de 1 a {n}.", en: "Enter a quantity from 1 to {n}.", es: "Ingresa una cantidad de 1 a {n}." },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  pkNvIv: { pt: "Nv. {lv} · IV {iv}", en: "Lv. {lv} · IV {iv}", es: "Nv. {lv} · IV {iv}" },
  total: { pt: "Total", en: "Total", es: "Total" },
  saldo: { pt: "Saldo da conta:", en: "Account balance:", es: "Saldo de la cuenta:" },
  insuficiente: { pt: "Saldo insuficiente nesta conta.", en: "Not enough balance on this account.", es: "Saldo insuficiente en esta cuenta." },
  gemasReal: {
    pt: "Gemas valem dinheiro real. Confira o item e o vendedor antes de confirmar.",
    en: "Gems are worth real money. Check the item and the seller before confirming.",
    es: "Las gemas valen dinero real. Revisa el artículo y el vendedor antes de confirmar.",
  },
  sorteio: {
    pt: "Se mais alguém tentar comprar o mesmo anúncio junto com você, o jogo faz um sorteio. Quem perde não paga nada.",
    en: "If someone else tries to buy the same listing at the same time, the game holds a draw. Whoever loses pays nothing.",
    es: "Si alguien más intenta comprar el mismo anuncio a la vez que tú, el juego hace un sorteo. Quien pierde no paga nada.",
  },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  comprando: { pt: "Comprando…", en: "Buying…", es: "Comprando…" },
  confirmar: { pt: "Confirmar compra", en: "Confirm purchase", es: "Confirmar compra" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
});

/** Compra manual de um anúncio. Pede confirmação com o total e mostra o resultado. */
export function BuyDialog({ listing, name, onClose, onDone }: { listing: Listing; name: string; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const accs = useOnlineAccounts();
  const openSheet = useSheet();
  const [account, setAccount] = useState<number | undefined>(undefined);
  const maxQty = listing.tipo === "pokemon" ? 1 : listing.qtd;
  const [qtyText, setQtyText] = useState(String(maxQty));
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<BuyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const parsedQty = qtyText.trim() === "" ? 0 : Math.floor(Number(qtyText));
  const qtyValid = listing.tipo === "pokemon" || (Number.isFinite(parsedQty) && parsedQty >= 1 && parsedQty <= maxQty);
  const qty = listing.tipo === "pokemon" ? 1 : qtyValid ? parsedQty : 0;
  const total = listing.preco * qty;
  const balOf = (a: (typeof accs)[number]) => (listing.moeda === "orb" ? a.gems : a.gold);
  const unit = listing.moeda === "orb" ? t(m.gemas) : t(m.gold);
  const need = listing.preco * (qtyValid ? qty : 1);
  const defaultAcc = accs.find((a) => balOf(a) >= need) ?? accs[0];
  const acc = accs.find((a) => a.id === account) ?? defaultAcc;
  const balance = acc ? balOf(acc) : 0;
  const short = !!acc && qtyValid && total > balance;

  const go = async () => {
    if (!acc || !qtyValid) return;
    setBusy(true);
    setError(null);
    try {
      const r = await marketApi.buy({ listing_id: listing.id, qty, price: listing.preco, moeda: listing.moeda, account_id: acc.id });
      setRes(r);
      onDone();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const outcome = res ? RESULT_TEXT[res.status] : null;
  const fi = listing.ficha;
  return (
    <Modal title={t(m.comprar, { name })} onClose={onClose}>
      {!res && (
        <>
          {listing.tipo === "pokemon" ? (
            <div className="tile flex items-center gap-3 p-3 text-sm">
              <PokemonSprite looktype={lookOf(fi as never)} size={52} />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="flex items-center gap-1.5 font-semibold leading-tight">
                  <span className="truncate">{fi?.nome ?? name}</span>
                  {fi?.shiny && <ShinyMark />}
                </p>
                <p className="tnum text-xs text-mute">
                  {t(m.pkNvIv, { lv: fi?.level != null ? fmtInt(fi.level) : "?", iv: fi?.ivTotal != null ? fmtInt(fi.ivTotal) : "—" })}
                  {fi?.potencia ? ` · P${fi.potencia}` : ""}
                </p>
                <p className="text-xs text-mute">
                  {t(m.vendedor)} <b className="text-fg">{listing.vendedor}</b>
                </p>
                {fi && (
                  <button type="button" className="btn mt-1.5 !py-1 !text-xs" onClick={(e) => openSheet({ kind: "pokemon", pokemon: { ...fi, dono: listing.vendedor }, listing: { id: listing.id, price: listing.preco, currency: listing.moeda === "orb" ? "orb" : "gold", qty: listing.qtd } }, e.currentTarget)}>
                    {t(m.ficha)}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="tile space-y-1 p-3 text-sm">
              <p>
                {t(m.vendedor)} <b>{listing.vendedor}</b>
              </p>
              <p className="flex items-center gap-2">
                {t(m.precoUn)} <Money v={listing.preco} moeda={listing.moeda} />
              </p>
            </div>
          )}
          {accs.length === 0 ? (
            <Notice tone="warn">{t(m.semConta)}</Notice>
          ) : (
            <>
              <label className="block space-y-1.5">
                <span className="label block">{t(m.contaCompra)}</span>
                <select className="field w-full" value={acc?.id ?? ""} onChange={(e) => setAccount(Number(e.target.value))}>
                  {accs.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nick} — {fmtShort(balOf(a))} {unit}
                    </option>
                  ))}
                </select>
              </label>
              {maxQty > 1 && (
                <label className="block space-y-1.5">
                  <span className="label block">{t(m.qtd, { n: fmtInt(maxQty) })}</span>
                  <input
                    className="field w-full tnum"
                    type="text"
                    inputMode="numeric"
                    value={qtyText}
                    onChange={(e) => setQtyText(e.target.value.replace(/\D/g, ""))}
                    onBlur={() => setQtyText(String(Math.min(maxQty, Math.max(1, Math.floor(Number(qtyText) || 0) || 1))))}
                  />
                </label>
              )}
              {!qtyValid && <Notice tone="warn">{t(m.qtdInvalida, { n: fmtInt(maxQty) })}</Notice>}
              <p className="tile flex items-center justify-between px-3 py-2.5 text-sm">
                <span>{t(m.total)}</span>
                <Money v={total} moeda={listing.moeda} className="font-display text-lg font-bold" />
              </p>
              <p className="text-xs text-mute">
                {t(m.saldo)} <Money v={balance} moeda={listing.moeda} />
              </p>
              {short && <Notice tone="error">{t(m.insuficiente)}</Notice>}
              {listing.moeda === "orb" && <Notice tone="warn">{t(m.gemasReal)}</Notice>}
              <p className="text-xs text-mute">{t(m.sorteio)}</p>
            </>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              {t(m.cancelar)}
            </button>
            <button type="button" className="btn" data-active="true" onClick={go} disabled={busy || !acc || !qtyValid || short}>
              {busy ? t(m.comprando) : t(m.confirmar)}
            </button>
          </div>
        </>
      )}
      {res && outcome && (
        <>
          <Notice tone={outcome.tone}>
            {t(outcome.text)}
            {res.detail && res.status !== "comprado" ? ` (${res.detail})` : ""}
          </Notice>
          <div className="flex justify-end">
            <button type="button" className="btn" data-active="true" onClick={onClose}>
              {t(m.fechar)}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
