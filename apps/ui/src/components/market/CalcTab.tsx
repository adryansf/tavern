import { useState } from "react";
import { type Moeda, PRECO_MIN, marketFee, priceForNet } from "@/lib/market";
import { fmtInt } from "@/lib/utils";
import { CurrencyToggle, Money, Seg, SectionHead, fmtDec } from "./shared";
import { usePref } from "@/lib/prefs";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  ruleGold: { pt: "Em Gold, a comissão é de 15% em qualquer anúncio.", en: "In gold, the fee is 15% on any listing.", es: "En oro, la comisión es del 15% en cualquier anuncio." },
  rulePoke: {
    pt: "Pokémon em Gemas: 13% até 500, 10% de 501 a 5.000 e 7,5% acima disso (cada faixa só sobre a sua parte).",
    en: "Pokémon in gems: 13% up to 500, 10% from 501 to 5,000 and 7.5% above that (each bracket only on its own part).",
    es: "Pokémon en gemas: 13% hasta 500, 10% de 501 a 5.000 y 7,5% por encima (cada tramo solo sobre su parte).",
  },
  ruleItem: { pt: "Item em Gemas: comissão fixa de 15%.", en: "Item in gems: flat 15% fee.", es: "Artículo en gemas: comisión fija del 15%." },
  oQueVende: { pt: "O que vende", en: "What you're selling", es: "Qué vendes" },
  item: { pt: "Item", en: "Item", es: "Artículo" },
  pokemon: { pt: "Pokémon", en: "Pokémon", es: "Pokémon" },
  calcTitle: { pt: "Quanto vou receber numa venda?", en: "How much will I get from a sale?", es: "¿Cuánto recibiré en una venta?" },
  calcHint: { pt: "Os dois campos são ligados: mude um e o outro acompanha.", en: "Both fields are linked: change one and the other follows.", es: "Los dos campos están vinculados: cambia uno y el otro se ajusta." },
  cobro: { pt: "Eu cobro (total)", en: "I charge (total)", es: "Cobro (total)" },
  valorCobrado: { pt: "Valor cobrado", en: "Amount charged", es: "Monto cobrado" },
  recebo: { pt: "Eu recebo (líquido)", en: "I get (net)", es: "Recibo (neto)" },
  valorRecebo: { pt: "Valor que recebo", en: "Amount I get", es: "Monto que recibo" },
  comissaoJogo: { pt: "Comissão do jogo ({pct}%)", en: "Game fee ({pct}%)", es: "Comisión del juego ({pct}%)" },
  mesmasContas: {
    pt: "Mesmas contas do jogo, com a comissão arredondada para cima. Preço mínimo por unidade: {min}.",
    en: "Same math as the game, with the fee rounded up. Minimum price per unit: {min}.",
    es: "Las mismas cuentas del juego, con la comisión redondeada hacia arriba. Precio mínimo por unidad: {min}.",
  },
  flipTitle: { pt: "Vale revender?", en: "Worth reselling?", es: "¿Vale revender?" },
  flipHint: { pt: "Preço por unidade. A comissão sai da venda; a compra não paga taxa.", en: "Price per unit. The fee comes out of the sale; buying has no fee.", es: "Precio por unidad. La comisión sale de la venta; la compra no paga comisión." },
  comproPor: { pt: "Compro por", en: "I buy for", es: "Compro por" },
  vendoPor: { pt: "Vendo por", en: "I sell for", es: "Vendo por" },
  quantidade: { pt: "Quantidade", en: "Quantity", es: "Cantidad" },
  custo: { pt: "Custo total", en: "Total cost", es: "Costo total" },
  receboVenda: { pt: "Recebo na venda", en: "I get from the sale", es: "Recibo en la venta" },
  comissao: { pt: "comissão −{n}", en: "fee −{n}", es: "comisión −{n}" },
  lucro: { pt: "Lucro", en: "Profit", es: "Ganancia" },
  sobreCusto: { pt: "{v}% sobre o custo", en: "{v}% on cost", es: "{v}% sobre el costo" },
  empata: { pt: "Empata vendendo a", en: "Break even selling at", es: "Empatas vendiendo a" },
  porUnidade: { pt: "por unidade", en: "per unit", es: "por unidad" },
  preencha: { pt: "Preencha o preço de compra e o de venda.", en: "Fill in the buy and sell prices.", es: "Completa el precio de compra y el de venta." },
  tabelaTitle: { pt: "Tabela de comissões", en: "Fee table", es: "Tabla de comisiones" },
  tabelaHint: { pt: "Quanto o jogo fica e quanto sobra, em Gemas. Em Gold é sempre 15%.", en: "How much the game keeps and how much is left, in gems. In gold it's always 15%.", es: "Cuánto se queda el juego y cuánto sobra, en gemas. En oro siempre es 15%." },
  venda: { pt: "Venda", en: "Sale", es: "Venta" },
  itemRecebe: { pt: "Item: recebe", en: "Item: you get", es: "Artículo: recibes" },
  pokeComissao: { pt: "Pokémon: comissão", en: "Pokémon: fee", es: "Pokémon: comisión" },
  pokeRecebe: { pt: "Pokémon: recebe", en: "Pokémon: you get", es: "Pokémon: recibes" },
});

const digits = (s: string) => Math.max(0, Math.floor(Number(s.replace(/\D/g, "")) || 0));
type Tipo = "item" | "pokemon";
const pctOf = (fee: number, total: number) => (total ? (fee / total) * 100 : 0);

function feeRule(moeda: Moeda, tipo: Tipo) {
  return moeda === "gold"
    ? m.ruleGold
    : tipo === "pokemon"
      ? m.rulePoke
      : m.ruleItem;
}

/** Moeda + o que vende (o tipo só muda a conta em Gemas). */
function Pickers({ moeda, setMoeda, tipo, setTipo }: { moeda: Moeda; setMoeda: (m: Moeda) => void; tipo: Tipo; setTipo: (t: Tipo) => void }) {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-2">
      <CurrencyToggle value={moeda} onChange={(c) => setMoeda(c as Moeda)} />
      <Seg label={t(m.oQueVende)} value={tipo} onChange={setTipo} options={[{ id: "item", label: t(m.item) }, { id: "pokemon", label: t(m.pokemon) }]} />
    </div>
  );
}

/**
 * Calculadora de venda: dois campos ligados, como a do próprio jogo.
 * Digite o quanto vai COBRAR e veja o que RECEBE, ou digite o que quer receber e veja o quanto cobrar.
 */
export function CalcCard() {
  const t = useT();
  const [moeda, setMoeda] = usePref<Moeda>("mercado.calc.moeda", ["gold", "orb"], "gold");
  const [tipo, setTipo] = usePref<Tipo>("mercado.calc.tipo", ["item", "pokemon"], "item");
  const [total, setTotal] = useState(100000);

  const fee = marketFee(total, moeda, tipo);
  const net = total - fee;

  return (
    <section className="card space-y-4 p-4 sm:p-5">
      <SectionHead title={t(m.calcTitle)} hint={t(m.calcHint)}>
        <Pickers moeda={moeda} setMoeda={setMoeda} tipo={tipo} setTipo={setTipo} />
      </SectionHead>

      <div className="grid items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
        <label className="block space-y-1.5">
          <span className="label block">{t(m.cobro)}</span>
          <input className="field tnum h-12 w-full font-display text-lg font-bold" inputMode="numeric" value={total ? fmtInt(total) : ""} onChange={(e) => setTotal(digits(e.target.value))} aria-label={t(m.valorCobrado)} />
        </label>
        <span className="hidden pt-5 text-center text-2xl text-mute sm:block" aria-hidden>
          ⇄
        </span>
        <label className="block space-y-1.5">
          <span className="label block">{t(m.recebo)}</span>
          <input
            className="field tnum h-12 w-full font-display text-lg font-bold text-success"
            inputMode="numeric"
            value={net ? fmtInt(net) : ""}
            onChange={(e) => {
              const want = digits(e.target.value);
              setTotal(want ? priceForNet(want, moeda, tipo) : 0);
            }}
            aria-label={t(m.valorRecebo)}
          />
        </label>
      </div>

      <p className="tile flex items-center justify-between px-3 py-2.5 text-sm">
        <span className="text-mute">{t(m.comissaoJogo, { pct: fmtDec(pctOf(fee, total), 1) })}</span>
        <span className="tnum inline-flex items-center gap-1 text-danger">
          −<Money v={fee} moeda={moeda} className="text-danger" />
        </span>
      </p>

      <p className="text-xs text-mute">
        {t(feeRule(moeda, tipo))} {t(m.mesmasContas, { min: PRECO_MIN })}
      </p>
    </section>
  );
}

/** Comprar para revender: líquido da venda, lucro, retorno e o preço de venda que empata. */
function FlipCard() {
  const t = useT();
  const [moeda, setMoeda] = usePref<Moeda>("mercado.flip.moeda", ["gold", "orb"], "gold");
  const [tipo, setTipo] = usePref<Tipo>("mercado.flip.tipo", ["item", "pokemon"], "item");
  const [buy, setBuy] = useState("");
  const [sell, setSell] = useState("");
  const [qty, setQty] = useState("1");
  const q = Math.max(1, digits(qty));
  const b = digits(buy);
  const s = digits(sell);
  const cost = b * q;
  const gross = s * q;
  const fee = marketFee(gross, moeda, tipo);
  const net = gross - fee;
  const profit = net - cost;
  const breakEven = cost ? Math.ceil(priceForNet(cost, moeda, tipo) / q) : 0;
  const ok = b > 0 && s > 0;

  return (
    <section className="card space-y-4 p-4 sm:p-5">
      <SectionHead title={t(m.flipTitle)} hint={t(m.flipHint)}>
        <Pickers moeda={moeda} setMoeda={setMoeda} tipo={tipo} setTipo={setTipo} />
      </SectionHead>
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          [t(m.comproPor), buy, setBuy],
          [t(m.vendoPor), sell, setSell],
          [t(m.quantidade), qty, setQty],
        ].map(([label, v, set]) => (
          <label key={label as string} className="block space-y-1.5">
            <span className="label block">{label as string}</span>
            <input className="field tnum w-full" inputMode="numeric" value={v as string} onChange={(e) => (set as (x: string) => void)(e.target.value.replace(/\D/g, ""))} aria-label={label as string} />
          </label>
        ))}
      </div>
      {ok ? (
        <div className="grid gap-2 sm:grid-cols-4">
          <div className="tile px-3 py-2.5">
            <p className="text-xs text-mute">{t(m.custo)}</p>
            <Money v={cost} moeda={moeda} className="font-semibold" />
          </div>
          <div className="tile px-3 py-2.5">
            <p className="text-xs text-mute">{t(m.receboVenda)}</p>
            <Money v={net} moeda={moeda} className="font-semibold text-success" />
            <p className="text-[11px] text-mute">{t(m.comissao, { n: fmtInt(fee) })}</p>
          </div>
          <div className={`tile px-3 py-2.5 ${profit >= 0 ? "tile-green" : ""}`}>
            <p className="text-xs text-mute">{t(m.lucro)}</p>
            <span className={`tnum font-display text-lg font-bold ${profit >= 0 ? "text-success" : "text-danger"}`}>
              {profit >= 0 ? "+" : "−"}
              {fmtInt(Math.abs(profit))}
            </span>
            <p className="text-[11px] text-mute">{cost ? t(m.sobreCusto, { v: `${profit >= 0 ? "+" : "−"}${fmtDec(Math.abs((profit / cost) * 100), 1)}` }) : ""}</p>
          </div>
          <div className="tile px-3 py-2.5">
            <p className="text-xs text-mute">{t(m.empata)}</p>
            <Money v={breakEven} moeda={moeda} className="font-semibold" />
            <p className="text-[11px] text-mute">{t(m.porUnidade)}</p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-mute">{t(m.preencha)}</p>
      )}
    </section>
  );
}

/** A comissão efetiva em alguns valores típicos (o que as faixas de Pokémon em Gemas fazem na prática). */
function FeeTable() {
  const tt = useT();
  const rows = [100, 500, 1000, 5000, 10_000, 50_000];
  return (
    <section className="card overflow-hidden">
      <div className="p-4 sm:p-5">
        <SectionHead title={tt(m.tabelaTitle)} hint={tt(m.tabelaHint)} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y border-line bg-tile/60 text-[11px] uppercase tracking-wider text-mute">
            <tr>
              <th className="px-4 py-2 text-left font-semibold">{tt(m.venda)}</th>
              <th className="px-4 py-2 text-right font-semibold">{tt(m.itemRecebe)}</th>
              <th className="px-4 py-2 text-right font-semibold">{tt(m.pokeComissao)}</th>
              <th className="px-4 py-2 text-right font-semibold">{tt(m.pokeRecebe)}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((t) => {
              const fp = marketFee(t, "orb", "pokemon");
              return (
                <tr key={t}>
                  <td className="px-4 py-2"><Money v={t} moeda="orb" /></td>
                  <td className="px-4 py-2 text-right"><Money v={t - marketFee(t, "orb", "item")} moeda="orb" className="justify-end" /></td>
                  <td className="tnum px-4 py-2 text-right text-mute">{fmtDec(pctOf(fp, t), 1)}%</td>
                  <td className="px-4 py-2 text-right"><Money v={t - fp} moeda="orb" className="justify-end font-semibold text-success" /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Aba Taxas: calculadora de venda, revenda e a tabela das comissões. */
export function FeesTab() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <CalcCard />
        <FlipCard />
      </div>
      <FeeTable />
    </div>
  );
}
