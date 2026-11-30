import { ChevronDown, Lock, TrendingUp } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Notice } from "@/components/SettingsView";
import { ItemSprite, PokemonSprite, ShinyMark, lookOf } from "@/components/Sprites";
import { Coin } from "@/components/ui";
import { type Listing, type MarketItem, type Moeda, type Wallet, marketApi } from "@/lib/market";
import { useAccountsMap } from "@/lib/telemetry";
import { fmtUsd } from "@/lib/valuation";
import { fmtDec, fmtInt } from "@/lib/utils";
import { PokemonSelos } from "@/components/PokemonSelos";
import { sheetTrigger, useSheet } from "@/lib/sheet";
import { useItemLabel } from "@/lib/lang";
import { CalcCard } from "./CalcTab";
import { AccountPicker, ErrorBox, Loading, Money, fmtWhen, secondsLabel, useAsync, useOnlineAccounts } from "./shared";
import { type StrMsg, msgs, tr, useT } from "@/lib/i18n";

const MOTIVO: Record<string, StrMsg> = {
  compra: { pt: "Depósito (compra de Gemas)", en: "Deposit (gem purchase)", es: "Depósito (compra de gemas)" },
  saque: { pt: "Saque", en: "Withdrawal", es: "Retiro" },
  saque_estorno: { pt: "Estorno de saque", en: "Withdrawal refund", es: "Reembolso de retiro" },
  market_venda: { pt: "Venda no Mercado", en: "Market sale", es: "Venta en el Mercado" },
  market_compra: { pt: "Compra no Mercado", en: "Market purchase", es: "Compra en el Mercado" },
  loja: { pt: "Loja", en: "Shop", es: "Tienda" },
  loja_estorno: { pt: "Estorno da loja", en: "Shop refund", es: "Reembolso de la tienda" },
  afiliado: { pt: "Afiliado", en: "Affiliate", es: "Afiliado" },
  ajuste_admin: { pt: "Ajuste da administração", en: "Admin adjustment", es: "Ajuste de la administración" },
  pvp_mensal: { pt: "Prêmio PVP mensal", en: "Monthly PvP prize", es: "Premio PvP mensual" },
};
const SAQUE_STATUS: Record<string, StrMsg> = {
  pendente: { pt: "Pendente", en: "Pending", es: "Pendiente" },
  aguardando_aprovacao: { pt: "Aguardando aprovação", en: "Awaiting approval", es: "Esperando aprobación" },
  enviando: { pt: "Enviando", en: "Sending", es: "Enviando" },
  confirmado: { pt: "Confirmado", en: "Confirmed", es: "Confirmado" },
  falhou: { pt: "Falhou (tenta de novo sozinho)", en: "Failed (retries on its own)", es: "Falló (se reintenta solo)" },
  cancelado: { pt: "Cancelado", en: "Canceled", es: "Cancelado" },
};

const m = msgs({
  nomeNv: { pt: "{nome} nv. {lv}", en: "{nome} lv. {lv}", es: "{nome} nv. {lv}" },
  abrirFicha: { pt: "Abrir a ficha de {v}", en: "Open {v}'s sheet", es: "Abrir la ficha de {v}" },
  expiraEm: { pt: "expira em {t}", en: "expires in {t}", es: "vence en {t}" },
  menorMercado: { pt: "Menor preço do mercado: {v} {moeda}", en: "Lowest market price: {v} {moeda}", es: "Precio más bajo del mercado: {v} {moeda}" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  menorPreco: { pt: "menor preço", en: "lowest price", es: "precio más bajo" },
  doMenor: { pt: "+{n}% do menor", en: "+{n}% over lowest", es: "+{n}% sobre el más bajo" },
  daMedia: { pt: " · +{n}% da média", en: " · +{n}% over avg", es: " · +{n}% sobre el promedio" },
  horaVender: { pt: "Hora de vender", en: "Time to sell", es: "Hora de vender" },
  nenhumRaro: {
    pt: "Nenhum item raro está caro em Gemas agora. Avisamos nos seus canais de notificação quando um que você tem ficar.",
    en: "No rare item is pricey in gems right now. We'll let you know on your notification channels when one you own is.",
    es: "Ningún artículo raro está caro en gemas ahora. Te avisamos en tus canales de notificación cuando uno que tienes lo esté.",
  },
  voceTem: {
    pt: (v: { n: string }) => <>você tem <b className="tnum font-semibold text-success">{v.n}</b></>,
    en: (v: { n: string }) => <>you have <b className="tnum font-semibold text-success">{v.n}</b></>,
    es: (v: { n: string }) => <>tienes <b className="tnum font-semibold text-success">{v.n}</b></>,
  },
  naoTem: { pt: "você não tem", en: "you don't have it", es: "no tienes" },
  media: { pt: "· média", en: "· avg", es: "· promedio" },
  conta: { pt: "conta {n}", en: "account {n}", es: "cuenta {n}" },
  itens: { pt: "Itens", en: "Items", es: "Artículos" },
  pokemon: { pt: "Pokémon", en: "Pokémon", es: "Pokémon" },
  ver: { pt: "Ver", en: "View", es: "Ver" },
  nenhumaOnline: { pt: "Nenhuma conta online.", en: "No accounts online.", es: "Ninguna cuenta en línea." },
  lendo: { pt: "Lendo as carteiras…", en: "Reading wallets…", es: "Leyendo las carteras…" },
  saldoTodas: { pt: "Saldo de todas as contas", en: "Balance of all accounts", es: "Saldo de todas las cuentas" },
  saldoDe: { pt: "Saldo de {v}", en: "{v}'s balance", es: "Saldo de {v}" },
  travados: { pt: "Saques travados em {v}", en: "Withdrawals locked on {v}", es: "Retiros bloqueados en {v}" },
  suporte: { pt: " Fale com o suporte do jogo.", en: " Contact the game's support.", es: " Habla con el soporte del juego." },
  leitura: { pt: "Somente leitura. Depósito e saque são feitos só dentro do jogo.", en: "Read-only. Deposits and withdrawals happen only inside the game.", es: "Solo lectura. Los depósitos y retiros se hacen solo dentro del juego." },
  taxaSaque: { pt: " 1 Gema ≈ US$ {v} no saque.", en: " 1 gem ≈ US$ {v} on withdrawal.", es: " 1 gema ≈ US$ {v} al retirar." },
  meusAnuncios: { pt: "Meus anúncios", en: "My listings", es: "Mis anuncios" },
  aVenda: { pt: "à venda", en: "for sale", es: "a la venta" },
  nenhumAnuncio: { pt: "Nenhum anúncio aberto. Anuncie dentro do jogo e ele aparece aqui.", en: "No open listings. List something in the game and it shows up here.", es: "Ningún anuncio abierto. Anuncia dentro del juego y aparecerá aquí." },
  saques: { pt: "Saques", en: "Withdrawals", es: "Retiros" },
  nenhumSaque: { pt: "Nenhum saque.", en: "No withdrawals.", es: "Ningún retiro." },
  recusado: { pt: "Recusado", en: "Refused", es: "Rechazado" },
  extrato: { pt: "Extrato", en: "Statement", es: "Extracto" },
  semMovimento: { pt: "Sem movimento.", en: "No activity.", es: "Sin movimientos." },
  falhaCarteira: { pt: "Não foi possível ler os dados da carteira.", en: "Couldn't read wallet data.", es: "No se pudieron leer los datos de la cartera." },
});

const CARO = 0.15; // mesmo corte da tag "Caro" da aba Preços
const MIN_SOLD = 3; // média de 7 dias só vale com algumas vendas
const DAY = 86400;

/** Bloco recolhido por padrão; só abre ao tocar no título (setinha). A lista dentro rola a partir de 5 linhas. */
function Fold({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <details className="card group overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-tile [&::-webkit-details-marker]:hidden">
        <span className="font-semibold">
          {title} <span className="tnum ml-1 text-sm font-normal text-mute">{count}</span>
        </span>
        <ChevronDown className="size-5 text-mute transition-transform duration-200 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-line">{children}</div>
    </details>
  );
}

interface Mine {
  account: number;
  nick: string;
  now: number;
  listings: Listing[];
}
interface Row {
  l: Listing;
  nick: string;
  drift: number;
}

/** Quanto o preço de `moeda` está acima da média (0.5 = +50%). null = sem média confiável ou preço de fachada. */
function premiumOf(it: MarketItem, moeda: Moeda): { floor: number; avg: number; prem: number } | null {
  const floor = moeda === "orb" ? it.minOrb : it.minGold;
  const avg = moeda === "orb" ? it.avgOrb : it.avgGold;
  const sold = moeda === "orb" ? it.soldOrb : it.soldGold;
  if (!floor || !avg || floor < avg * 0.1 || (sold ?? 0) < MIN_SOLD) return null;
  return { floor, avg, prem: floor / avg - 1 };
}

/** Uma linha por anúncio: o que é, de qual conta, quando expira; à direita o preço e como ele está no mercado. */
function ListingRow({ r, it }: { r: Row; it?: MarketItem }) {
  const t = useT();
  const L = useItemLabel();
  const { l, drift } = r;
  const left = l.expiraEm ? Math.max(0, Math.round((l.expiraEm - (Date.now() + drift)) / 1000)) : null;
  const isMon = l.tipo === "pokemon";
  const name = isMon ? t(m.nomeNv, { nome: l.ficha?.nome ?? "Pokémon", lv: l.ficha?.level ?? "?" }) : (l.ficha?.nome ?? (it ? L(it.name, it.id) : `item #${l.itemId}`));
  const floor = !isMon && it ? (l.moeda === "orb" ? it.minOrb : it.minGold) : null;
  const avg = !isMon && it ? (l.moeda === "orb" ? it.avgOrb : it.avgGold) : null;
  const vsAvg = avg ? l.preco / avg - 1 : null;
  const openSheet = useSheet();
  const ficha = isMon ? l.ficha : undefined;
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <div
        className={`flex min-w-0 flex-1 items-center gap-3 ${ficha ? "-m-1 cursor-pointer rounded-lg p-1 transition-colors hover:bg-tile" : ""}`}
        {...(ficha ? { "aria-label": t(m.abrirFicha, { v: ficha.nome ?? "Pokémon" }), ...sheetTrigger((el) => openSheet({ kind: "pokemon", pokemon: { ...ficha, dono: r.nick }, listing: { id: l.id, price: l.preco, currency: l.moeda === "orb" ? "orb" as const : "gold" as const, qty: l.qtd } }, el)) } : {})}
      >
      <span className="grid size-10 shrink-0 place-items-center">
        {isMon ? <PokemonSprite looktype={lookOf(l.ficha as never)} size={40} /> : <ItemSprite icon={it?.icon} size={36} alt="" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 font-semibold leading-tight">
          <span className="truncate">{name}</span>
          {isMon && l.ficha?.shiny && <ShinyMark />}
          {!isMon && l.qtd > 1 && <span className="tnum shrink-0 font-medium text-mute">×{fmtInt(l.qtd)}</span>}
        </p>
        {ficha && <PokemonSelos pk={ficha as never} compact className="mt-1" />}
        <p className="mt-0.5 truncate text-xs text-mute">
          {r.nick}
          {left != null && (
            <>
              {" · "}
              <span className={left < DAY ? "font-semibold text-danger" : ""}>{t(m.expiraEm, { t: secondsLabel(left) })}</span>
            </>
          )}
        </p>
      </div>
      </div>
      <div className="shrink-0 text-right">
        <Money v={l.preco} moeda={l.moeda} className="text-base font-semibold" />
        {floor != null && (
          <p className={`text-xs ${l.preco <= floor ? "font-semibold text-success" : "text-mute"}`} title={t(m.menorMercado, { v: fmtInt(floor), moeda: l.moeda === "orb" ? t(m.gemas) : t(m.gold) })}>
            {l.preco <= floor ? t(m.menorPreco) : t(m.doMenor, { n: Math.round(((l.preco - floor) / floor) * 100) })}
            {vsAvg != null && vsAvg >= CARO && <span className="font-semibold text-info">{t(m.daMedia, { n: Math.round(vsAvg * 100) })}</span>}
          </p>
        )}
      </div>
    </li>
  );
}

/** Itens raros que estão caros em Gemas agora (acima da média de 7 dias). Os que eu tenho vêm primeiro. */
function SellNow({ items, owned }: { items: MarketItem[]; owned: Map<number, number> }) {
  const t = useT();
  const hot = useMemo(() => {
    const out: { it: MarketItem; qty: number; floor: number; avg: number; prem: number }[] = [];
    for (const it of items) {
      if (!it.rare) continue;
      const p = premiumOf(it, "orb"); // só Gemas
      if (p && p.prem >= CARO) out.push({ it, qty: owned.get(it.id) ?? 0, ...p });
    }
    return out.sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0) || b.prem - a.prem).slice(0, 8);
  }, [items, owned]);

  return (
    <section className="space-y-2" aria-labelledby="sell-now">
      <h2 id="sell-now" className="section-title flex items-center gap-2 px-1">
        <TrendingUp className="size-4 text-info" aria-hidden /> {t(m.horaVender)}
      </h2>
      {hot.length === 0 ? (
        <p className="card px-4 py-3 text-sm text-mute">{t(m.nenhumRaro)}</p>
      ) : (
        <ul className="card grid overflow-hidden sm:grid-cols-2">
          {hot.map(({ it, qty, floor, avg, prem }) => (
            <li key={it.id} className={`-mt-px flex items-center gap-3 border-t border-line px-3 py-2.5 sm:odd:border-r ${qty ? "bg-success/5" : ""}`}>
              <span className="grid size-10 shrink-0 place-items-center">
                <ItemSprite icon={it.icon} size={36} alt="" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold leading-tight text-fg">{it.name}</p>
                <p className="mt-1 text-xs text-mute">
                  {qty ? (
                    t(m.voceTem, { n: fmtInt(qty) })
                  ) : (
                    t(m.naoTem)
                  )}{" "}
                  {t(m.media)} <Money v={avg} moeda="orb" short className="text-mute" />
                </p>
              </div>
              <div className="shrink-0 text-right">
                <Money v={floor} moeda="orb" short className="font-semibold text-fg" />
                <p className="tnum text-xs font-semibold text-info">+{Math.round(prem * 100)}%</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Minha conta: saldo (de uma conta ou de todas somadas), o que vender, anúncios abertos, saques, extrato e a calculadora. */
export function MineTab() {
  const t = useT();
  const accs = useOnlineAccounts();
  const accounts = useAccountsMap();
  const [sel, setSel] = useState<number | undefined>(undefined);
  const all = sel === 0;
  const targets = all ? accs : accs.filter((a) => a.id === sel);

  const load = useCallback(async () => {
    const ids = targets.map((a) => a.id);
    const [w, mn] = await Promise.all([
      Promise.allSettled(ids.map((id) => marketApi.wallet(id))),
      Promise.allSettled(ids.map((id) => marketApi.mine(id))),
    ]);
    const wallets = w.flatMap((x) => (x.status === "fulfilled" && x.value && typeof x.value === "object" ? [x.value] : []));
    const mines: Mine[] = mn.flatMap((x, i) =>
      x.status === "fulfilled" && x.value && typeof x.value === "object"
        ? [{ ...x.value, listings: Array.isArray(x.value.listings) ? x.value.listings : [], nick: targets[i]?.nick ?? t(m.conta, { n: x.value.account }) }]
        : [],
    );
    if (!wallets.length && w.length) {
      const rej = w.find((x): x is PromiseRejectedResult => x.status === "rejected");
      if (rej) throw rej.reason;
      if (!mines.length) throw new Error(tr(m.falhaCarteira));
    }
    return { wallets, mines };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, accs.map((a) => a.id).join(",")]);

  const data = useAsync(load, [sel, accs.length], { every: 60000, skip: sel === undefined || targets.length === 0 });
  const ov = useAsync(() => marketApi.overview(), [], { every: 60000 });
  const market = useMemo(() => new Map((ov.data?.items ?? []).map((i) => [i.id, i])), [ov.data]);

  const owned = useMemo(() => {
    const m = new Map<number, number>();
    for (const a of targets) for (const it of accounts[a.key]?.inventory?.items ?? []) if (it.rare) m.set(it.id, (m.get(it.id) ?? 0) + it.qty); // só itens raros
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, sel, accs.length]);

  const wallets: Wallet[] = (data.data?.wallets ?? []).filter((w): w is Wallet => !!w);
  const gems = wallets.reduce((s, w) => s + (w?.balance ?? 0), 0);
  const gold = targets.reduce((s, a) => s + a.gold, 0);
  const rate = wallets.find((w) => w?.prices?.saque)?.prices?.saque;
  const withdrawals = wallets.flatMap((w) => (w?.withdrawals ?? []).map((x) => ({ ...x, nick: w.nick })));
  const ledger = wallets
    .flatMap((w) => (w?.ledger ?? []).map((x) => ({ ...x, nick: w.nick })))
    .sort((a, b) => (b.em ?? b.ts ?? 0) - (a.em ?? a.ts ?? 0));
  const rows: Row[] = (data.data?.mines ?? []).flatMap((mn) => (mn?.listings ?? []).map((l) => ({ l, nick: mn.nick, drift: (mn.now ?? Date.now()) - Date.now() })));
  const groups = useMemo(() => {
    const items = rows.filter((r) => r.l.tipo !== "pokemon").sort((x, y) => (x.l.ficha?.nome ?? market.get(x.l.itemId ?? 0)?.name ?? "").localeCompare(y.l.ficha?.nome ?? market.get(y.l.itemId ?? 0)?.name ?? "") || x.nick.localeCompare(y.nick));
    const mons = rows.filter((r) => r.l.tipo === "pokemon").sort((x, y) => y.l.preco - x.l.preco);
    return [
      { key: "itens", title: m.itens, list: items },
      { key: "pokemon", title: m.pokemon, list: mons },
    ].filter((g) => g.list.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data, market]);
  const listed = (moeda: Moeda) => rows.filter((r) => r.l.moeda === moeda).reduce((s, r) => s + r.l.preco * (r.l.tipo === "pokemon" ? 1 : r.l.qtd), 0);
  const locked = wallets.filter((w) => w?.withdrawLocked);

  return (
    <div className="space-y-4 sm:space-y-5">
      <AccountPicker value={sel} onChange={setSel} label={t(m.ver)} allowAll />

      {accs.length === 0 ? (
        <p className="card p-6 text-center text-sm text-mute">{t(m.nenhumaOnline)}</p>
      ) : data.loading && !data.data ? (
        <Loading text={t(m.lendo)} />
      ) : data.error && !data.data ? (
        <ErrorBox error={data.error} onRetry={data.reload} />
      ) : (
        <>
          <section className="space-y-2" aria-label={all ? t(m.saldoTodas) : t(m.saldoDe, { v: targets[0]?.nick ?? "" })}>
            <div className="card grid grid-cols-2 divide-x divide-line overflow-hidden">
              <div className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
                <p className="text-xs font-medium text-mute sm:text-sm">{t(m.gemas)}</p>
                <p className="mt-1.5 flex items-center gap-1.5 font-display text-2xl font-bold leading-none tracking-tight tnum sm:text-[2.5rem]">
                  <Coin kind="gem" size={26} />
                  {fmtInt(gems)}
                </p>
                {rate ? <p className="mt-2 text-sm font-semibold text-success tnum">≈ {fmtUsd(gems * rate)}</p> : null}
              </div>
              <div className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
                <p className="text-xs font-medium text-mute sm:text-sm">{t(m.gold)}</p>
                <Money v={gold} moeda="gold" short className="mt-1.5 font-display text-2xl font-bold leading-none tracking-tight sm:text-[2.5rem] [&_img]:size-6" />
                <p className="mt-2 text-sm text-mute tnum">{fmtInt(gold)}</p>
              </div>
            </div>

            {all && targets.length > 1 && (
              <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {targets.map((a) => {
                  const w = wallets.find((x) => x?.account === a.id);
                  return (
                    <li key={a.id} className="tile min-w-0 px-3 py-2">
                      <p className="truncate text-sm font-semibold">{a.nick}</p>
                      <p className="mt-1 flex items-center justify-between gap-2 text-xs">
                        <Money v={a.gold} moeda="gold" short />
                        <Money v={w?.balance ?? a.gems} moeda="orb" className="font-semibold" />
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}

            {locked.map((w) => (
              <Notice key={w.account} tone="error">
                {t(m.travados, { v: w.nick })}
                {w.withdrawLocked?.motivo ? `: ${w.withdrawLocked.motivo}` : "."}{t(m.suporte)}
              </Notice>
            ))}
            <p className="flex items-center gap-1.5 px-1 text-xs text-mute">
              <Lock className="size-3.5 shrink-0" aria-hidden /> {t(m.leitura)}
              {rate ? t(m.taxaSaque, { v: fmtDec(rate, 4) }) : ""}
            </p>
          </section>

          <SellNow items={ov.data?.items ?? []} owned={owned} />

          <section className="space-y-2" aria-labelledby="my-listings">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
              <h2 id="my-listings" className="section-title">
                {t(m.meusAnuncios)} {rows.length ? <span className="tnum font-sans text-sm font-normal text-mute">{rows.length}</span> : null}
              </h2>
              {rows.length > 0 && (
                <p className="flex items-center gap-3 text-xs text-mute">
                  {t(m.aVenda)}
                  {listed("orb") > 0 && <Money v={listed("orb")} moeda="orb" short className="font-semibold text-fg" />}
                  {listed("gold") > 0 && <Money v={listed("gold")} moeda="gold" short className="font-semibold" />}
                </p>
              )}
            </div>
            {rows.length === 0 ? (
              <p className="card p-4 text-center text-sm text-mute">{t(m.nenhumAnuncio)}</p>
            ) : (
              <div className="card divide-y divide-line overflow-hidden">
                {groups.map((g) => (
                  <div key={g.key}>
                    <p className="bg-tile/60 px-3 py-1.5 text-xs font-semibold text-mute">
                      {t(g.title)} <span className="tnum font-normal">{g.list.length}</span>
                    </p>
                    <ul className="divide-y divide-line">
                      {g.list.map((r) => (
                        <ListingRow key={`${r.nick}-${r.l.id}`} r={r} it={r.l.itemId != null ? market.get(r.l.itemId) : undefined} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <CalcCard />

      {data.data && (
        <div className="space-y-2">
          <Fold title={t(m.saques)} count={withdrawals.length}>
            {withdrawals.length === 0 ? (
              <p className="p-4 text-center text-sm text-mute">{t(m.nenhumSaque)}</p>
            ) : (
              <ul className="max-h-[13rem] divide-y divide-line overflow-y-auto overscroll-contain">
                {withdrawals.map((s, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                    <span className="tnum inline-flex items-center gap-1">
                      −<Coin kind="gem" size={14} />{fmtInt(s.orbs)} <span className="text-mute">· {fmtUsd(s.usdt)}</span>
                      {all && <span className="ml-2 text-xs text-mute">{s.nick}</span>}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.status === "confirmado" ? "bg-success/10 text-success" : s.status === "falhou" || s.status === "cancelado" ? "bg-danger/10 text-danger" : "bg-warning/10 text-warning"}`}>
                      {s.recusado ? t(m.recusado) : (SAQUE_STATUS[s.status] ? t(SAQUE_STATUS[s.status]) : s.status)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Fold>
          <Fold title={t(m.extrato)} count={ledger.length}>
            {ledger.length === 0 ? (
              <p className="p-4 text-center text-sm text-mute">{t(m.semMovimento)}</p>
            ) : (
              <ul className="max-h-[13rem] divide-y divide-line overflow-y-auto overscroll-contain">
                {ledger.slice(0, 100).map((l, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                    <span className="min-w-0 truncate">
                      {MOTIVO[l.motivo] ? t(MOTIVO[l.motivo]) : l.motivo}
                      <span className="ml-2 text-xs text-mute">
                        {fmtWhen(l.em ?? l.ts)}
                        {all ? ` · ${l.nick}` : ""}
                      </span>
                    </span>
                    <span className={`tnum inline-flex shrink-0 items-center gap-1 font-semibold ${l.delta > 0 ? "text-success" : "text-danger"}`}>
                      {l.delta > 0 ? "+" : ""}
                      <Coin kind="gem" size={14} />
                      {fmtInt(l.delta)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Fold>
        </div>
      )}
    </div>
  );
}
