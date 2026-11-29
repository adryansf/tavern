import { useState } from "react";
import { Modal, Notice } from "@/components/SettingsView";
import { type BuyResult, type Listing, marketApi } from "@/lib/market";
import { useSheet } from "@/lib/sheet";
import { fmtInt } from "@/lib/utils";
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
  const acc = accs.find((a) => a.id === account) ?? accs[0];
  const maxQty = listing.tipo === "pokemon" ? 1 : listing.qtd;
  const [qty, setQty] = useState(maxQty);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<BuyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const total = listing.preco * qty;
  const balance = acc ? (listing.moeda === "orb" ? acc.gems : acc.gold) : 0;
  const short = !!acc && total > balance;

  const go = async () => {
    if (!acc) return;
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
  return (
    <Modal title={t(m.comprar, { name })} onClose={onClose}>
      {!res && (
        <>
          <div className="tile space-y-1 p-3 text-sm">
            <p>
              {t(m.vendedor)} <b>{listing.vendedor}</b>
            </p>
            <p className="flex items-center gap-2">
              {t(m.precoUn)} <Money v={listing.preco} moeda={listing.moeda} />
            </p>
            {listing.tipo === "pokemon" && listing.ficha && (
              <button type="button" className="btn mt-1" onClick={(e) => openSheet({ kind: "pokemon", pokemon: { ...listing.ficha, dono: listing.vendedor }, listing: { id: listing.id, price: listing.preco, currency: listing.moeda === "orb" ? "orb" : "gold", qty: listing.qtd } }, e.currentTarget)}>
                {t(m.ficha)}
              </button>
            )}
          </div>
          {accs.length === 0 ? (
            <Notice tone="warn">{t(m.semConta)}</Notice>
          ) : (
            <>
              <label className="block space-y-1.5">
                <span className="label block">{t(m.contaCompra)}</span>
                <select className="field w-full" value={acc?.id} onChange={(e) => setAccount(Number(e.target.value))}>
                  {accs.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nick}
                    </option>
                  ))}
                </select>
              </label>
              {maxQty > 1 && (
                <label className="block space-y-1.5">
                  <span className="label block">{t(m.qtd, { n: fmtInt(maxQty) })}</span>
                  <input className="field w-full" inputMode="numeric" value={qty} onChange={(e) => setQty(Math.min(maxQty, Math.max(1, Math.floor(Number(e.target.value.replace(/\D/g, "")) || 1))))} />
                </label>
              )}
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
            <button className="btn" onClick={onClose} disabled={busy}>
              {t(m.cancelar)}
            </button>
            <button className="btn" data-active="true" onClick={go} disabled={busy || !acc || short}>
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
            <button className="btn" data-active="true" onClick={onClose}>
              {t(m.fechar)}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
