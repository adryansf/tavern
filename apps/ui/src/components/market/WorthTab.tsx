import { Info, Scale } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Check2 } from "@/components/SettingsView";
import { PokemonSprite, ShinyMark } from "@/components/Sprites";
import { actions, type PokemonSheet } from "@/lib/actions";
import { type CandidateSheet, marketApi } from "@/lib/market";
import { fmtInt, fmtShort } from "@/lib/utils";
import { useMarketNav } from "./nav";
import { KpiCard, Money, SectionHead, errMsg, fmtDec, parseNum, useAsync, useOnlineAccounts } from "./shared";
import { type Analise, analisar, mensagem } from "./valeEngine";
import { msgs, tr, useT } from "@/lib/i18n";

const m = msgs({
  nunca: { pt: "nunca", en: "never", es: "nunca" },
  naHora: { pt: "na hora", en: "instantly", es: "al instante" },
  min: { pt: "{n} min", en: "{n} min", es: "{n} min" },
  h: { pt: "{n} h", en: "{n} h", es: "{n} h" },
  dias: { pt: "{n} dias", en: "{n} days", es: "{n} días" },
  notaAria: { pt: "Nota {v} de 10: {label}", en: "Score {v} out of 10: {label}", es: "Nota {v} de 10: {label}" },
  trailAria: { pt: "XP por hora do candidato a cada nível", en: "Candidate's XP per hour at each level", es: "XP por hora del candidato en cada nivel" },
  nv: { pt: "nv. {n}", en: "lv. {n}", es: "nv. {n}" },
  candidatoLeg: { pt: "candidato", en: "candidate", es: "candidato" },
  seuAgora: { pt: "seu de agora", en: "your current one", es: "el tuyo actual" },
  preparando: { pt: "Preparando", en: "Preparing", es: "Preparando" },
  escolhaEspecie: { pt: "Escolha a espécie do candidato.", en: "Choose the candidate's species.", es: "Elige la especie del candidato." },
  seuTitle: { pt: "Seu Pokémon de agora", en: "Your current Pokémon", es: "Tu Pokémon actual" },
  seuHint: { pt: "O equipado na conta, no nível de hoje.", en: "The one equipped on the account, at today's level.", es: "El equipado en la cuenta, en el nivel de hoy." },
  nenhumaOnline: { pt: "Nenhuma conta online.", en: "No accounts online.", es: "Ninguna cuenta en línea." },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  meLine: {
    pt: "nv. {lv} · Potência P{p} · Qualidade {q} · treinador {tr}",
    en: "lv. {lv} · Potency P{p} · Quality {q} · trainer {tr}",
    es: "nv. {lv} · Potencia P{p} · Calidad {q} · entrenador {tr}",
  },
  carregando: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  candTitle: { pt: "Candidato", en: "Candidate", es: "Candidato" },
  candHint: { pt: "Da vitrine (ícone de balança) ou à mão.", en: "From the showcase (scale icon) or by hand.", es: "Del escaparate (ícono de balanza) o a mano." },
  doAnuncio: { pt: "Do anúncio", en: "From listing", es: "Del anuncio" },
  aMao: { pt: "À mão", en: "By hand", es: "A mano" },
  listingLine: { pt: "nv. {lv} · P{p} · IV {iv}", en: "lv. {lv} · P{p} · IV {iv}", es: "nv. {lv} · P{p} · IV {iv}" },
  especie: { pt: "Espécie", en: "Species", es: "Especie" },
  especieCand: { pt: "Espécie do candidato", en: "Candidate's species", es: "Especie del candidato" },
  nivel: { pt: "Nível", en: "Level", es: "Nivel" },
  ivTotal: { pt: "IV total (6–192)", en: "Total IV (6–192)", es: "IV total (6–192)" },
  qualidade: { pt: "Qualidade", en: "Quality", es: "Calidad" },
  potencia: { pt: "Potência (1–5)", en: "Potency (1–5)", es: "Potencia (1–5)" },
  semFicha: {
    pt: "Sem a ficha, os seis IVs repartem o total por igual e a qualidade vazia vale 1.",
    en: "Without the sheet, the six IVs split the total evenly and an empty quality counts as 1.",
    es: "Sin la ficha, los seis IVs reparten el total por igual y la calidad vacía vale 1.",
  },
  simulando: { pt: "Simulando…", en: "Simulating…", es: "Simulando…" },
  valeAPena: { pt: "Vale a pena?", en: "Worth it?", es: "¿Vale la pena?" },
  cadaDegrau: {
    pt: "Cada degrau de nível roda o simulador em todas as hunts liberadas. Pode levar alguns segundos.",
    en: "Each level step runs the simulator on every unlocked hunt. It may take a few seconds.",
    es: "Cada escalón de nivel ejecuta el simulador en todas las hunts desbloqueadas. Puede tardar unos segundos.",
  },
  oCandidato: { pt: "O candidato", en: "The candidate", es: "El candidato" },
  acima: { pt: "(nv. {n}) já está acima do nível do seu e", en: "(lv. {n}) is already above your Pokémon's level and", es: "(nv. {n}) ya está por encima del nivel del tuyo y" },
  mesmoNivel: { pt: "no mesmo nível do seu ({n})", en: "at the same level as yours ({n})", es: "en el mismo nivel que el tuyo ({n})" },
  subindo: { pt: "subindo do nível {de} até o {ate}", en: "leveling from {de} to {ate}", es: "subiendo del nivel {de} al {ate}" },
  rende: {
    pt: (v: { x: string }) => <>rende <b className="tnum">{v.x}</b> o XP/h do seu Pokémon de agora.</>,
    en: (v: { x: string }) => <>yields <b className="tnum">{v.x}</b> your current Pokémon's XP/h.</>,
    es: (v: { x: string }) => <>rinde <b className="tnum">{v.x}</b> el XP/h de tu Pokémon actual.</>,
  },
  escala: {
    pt: "5 = igual ao de agora; 0 = metade do XP/h ou menos; 10 = o triplo (escala teórica). Quem demora a se pagar perde até 3 pontos.",
    en: "5 = same as now; 0 = half the XP/h or less; 10 = triple (theoretical scale). Slow payback loses up to 3 points.",
    es: "5 = igual al actual; 0 = la mitad del XP/h o menos; 10 = el triple (escala teórica). Si tarda en pagarse, pierde hasta 3 puntos.",
  },
  xpSeu: { pt: "XP/h do seu, hoje", en: "Your XP/h, today", es: "XP/h del tuyo, hoy" },
  naHunt: { pt: "Hunt: {nome}", en: "Hunt: {nome}", es: "Hunt: {nome}" },
  semHunt: { pt: "sem hunt viável", en: "no viable hunt", es: "sin hunt viable" },
  xpDele: { pt: "XP/h dele no nv. {n}", en: "Its XP/h at lv. {n}", es: "Su XP/h en el nv. {n}" },
  empataNivel: { pt: "Empata no nível", en: "Breaks even at level", es: "Empata en el nivel" },
  depoisDe: { pt: "depois de {h} de caça", en: "after {h} of hunting", es: "después de {h} de caza" },
  jaRende: { pt: "já rende igual ou mais", en: "already yields the same or more", es: "ya rinde igual o más" },
  naoAlcanca: { pt: "não alcança o seu de agora", en: "never catches up with your current one", es: "no alcanza al tuyo actual" },
  sePaga: { pt: "Se paga em", en: "Pays off in", es: "Se paga en" },
  naoPaga: { pt: "não chega a se pagar", en: "never pays off", es: "no llega a pagarse" },
  xpDeixado: { pt: "{xp} de XP deixado de ganhar", en: "{xp} XP not earned", es: "{xp} de XP sin ganar" },
  semXpPerdido: { pt: "sem XP perdido", en: "no XP lost", es: "sin XP perdido" },
  trilhaTitle: { pt: "A trilha do candidato", en: "The candidate's path", es: "La ruta del candidato" },
  trilhaHint: {
    pt: "XP/h na melhor hunt liberada a cada nível. Até o nível de hoje: {h} de caça.",
    en: "XP/h at the best unlocked hunt at each level. Up to today's level: {h} of hunting.",
    es: "XP/h en la mejor hunt desbloqueada en cada nivel. Hasta el nivel de hoy: {h} de caza.",
  },
  rotaTitle: { pt: "Rota sugerida", en: "Suggested route", es: "Ruta sugerida" },
  rotaHint: { pt: "Em que hunt treinar o candidato em cada trecho.", en: "Which hunt to train the candidate at in each stretch.", es: "En qué hunt entrenar al candidato en cada tramo." },
  hunt: { pt: "Hunt", en: "Hunt", es: "Hunt" },
  niveis: { pt: "Níveis", en: "Levels", es: "Niveles" },
  tempo: { pt: "Tempo", en: "Time", es: "Tiempo" },
  nenhumaViavel: { pt: "nenhuma viável", en: "none viable", es: "ninguna viable" },
  rodape: {
    pt: "Mesma conta do pokeidleguide.io (aba Comprar), com o simulador de hunts do Mapa: com poção, sem AoE, TM, bike, casa e bônus. O seu Pokémon fica congelado no nível de hoje. O teto pelo Mercado (os melhores vendidos simulados no mesmo nível) não é calculado aqui, então a nota usa a escala teórica (10 = 3× o XP/h de agora).",
    en: "Same math as pokeidleguide.io (Buy tab), with the Map's hunt simulator: with potion, no AoE, TM, bike, house or bonuses. Your Pokémon stays frozen at today's level. The Market ceiling (the best sellers simulated at the same level) isn't calculated here, so the score uses the theoretical scale (10 = 3× the current XP/h).",
    es: "La misma cuenta de pokeidleguide.io (pestaña Comprar), con el simulador de hunts del Mapa: con poción, sin AoE, TM, bici, casa ni bonificaciones. Tu Pokémon queda congelado en el nivel de hoy. El techo del Mercado (los mejores vendidos simulados en el mismo nivel) no se calcula aquí, así que la nota usa la escala teórica (10 = 3× el XP/h actual).",
  },
  vazioTitle: { pt: "Troco o meu Pokémon por este?", en: "Should I swap my Pokémon for this one?", es: "¿Cambio mi Pokémon por este?" },
  vazioText: {
    pt: "Escolha um anúncio na vitrine de Pokémon (ícone de balança) ou preencha o candidato. A conta simula o candidato subindo de nível até o seu e mostra quando ele empata, quanto tempo leva para se pagar e uma nota de 0 a 10.",
    en: "Pick a listing in the Pokémon showcase (scale icon) or fill in the candidate. It simulates the candidate leveling up to yours and shows when it breaks even, how long it takes to pay off and a score from 0 to 10.",
    es: "Elige un anuncio en el escaparate de Pokémon (ícono de balanza) o completa el candidato. La cuenta simula al candidato subiendo de nivel hasta el tuyo y muestra cuándo empata, cuánto tarda en pagarse y una nota de 0 a 10.",
  },
});

type Cand = Pick<CandidateSheet, "speciesId" | "level" | "shiny" | "quality" | "potencia" | "stats" | "ivs" | "refino"> & { nome: string | null; looktype?: number | null };

const horas = (h: number) => (!Number.isFinite(h) ? tr(m.nunca) : h <= 0 ? tr(m.naHora) : h < 1 ? tr(m.min, { n: Math.max(1, Math.round(h * 60)) }) : h < 48 ? tr(m.h, { n: fmtDec(h, 1) }) : tr(m.dias, { n: fmtDec(h / 24, 1) }));
const scoreColor = (n: number) => (n < 2.5 ? "rgb(var(--danger))" : n < 4.5 ? "rgb(var(--warning))" : n < 5.5 ? "rgb(var(--mute))" : "rgb(var(--success))");

/** Semicírculo de 0 a 10 com a nota no meio. */
function Gauge({ value, label }: { value: number; label: string }) {
  const r = 52;
  const t = useT();
  const len = Math.PI * r;
  const f = Math.max(0, Math.min(1, value / 10));
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 128 74" className="w-44" role="img" aria-label={t(m.notaAria, { v: fmtDec(value, 1), label })}>
        <path d="M12 66 A52 52 0 0 1 116 66" fill="none" stroke="rgb(var(--line))" strokeWidth="10" strokeLinecap="round" />
        <path d="M12 66 A52 52 0 0 1 116 66" fill="none" stroke={scoreColor(value)} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${len * f} ${len}`} />
        <text x="64" y="60" textAnchor="middle" className="fill-fg font-display" fontSize="26" fontWeight="700">
          {fmtDec(value, 1)}
        </text>
      </svg>
      <p className="-mt-1 font-display text-lg font-bold" style={{ color: scoreColor(value) }}>{label}</p>
    </div>
  );
}

/** XP/h do candidato subindo de nível contra a linha do seu Pokémon de agora. */
function TrailChart({ a }: { a: Analise }) {
  const t = useT();
  const pts = a.trilha;
  if (pts.length < 2) return null;
  const W = 600;
  const H = 150;
  const pad = 10;
  const max = Math.max(a.atual.xpH, ...pts.map((p) => p.xpH)) * 1.08 || 1;
  const lo = pts[0].nivel;
  const hi = pts[pts.length - 1].nivel;
  const x = (n: number) => pad + ((n - lo) / Math.max(1, hi - lo)) * (W - 2 * pad);
  const y = (v: number) => H - pad - (v / max) * (H - 2 * pad);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={t(m.trailAria)}>
        <line x1={pad} x2={W - pad} y1={y(a.atual.xpH)} y2={y(a.atual.xpH)} stroke="#6cb6ff" strokeWidth="2" strokeDasharray="6 5" />
        <polyline fill="none" stroke="rgb(var(--brand))" strokeWidth="2.5" strokeLinejoin="round" points={pts.map((p) => `${x(p.nivel)},${y(p.xpH)}`).join(" ")} />
        {a.comparacao.empate && a.comparacao.empate.horas > 0 && <circle cx={x(a.comparacao.empate.nivel)} cy={y(a.atual.xpH)} r="5" fill="rgb(var(--success))" />}
      </svg>
      <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-mute">
        <span>{t(m.nv, { n: fmtInt(lo) })}</span>
        <span className="flex gap-3">
          <span className="inline-flex items-center gap-1"><span className="inline-block h-0.5 w-3 bg-brand" /> {t(m.candidatoLeg)}</span>
          <span className="inline-flex items-center gap-1"><span className="inline-block h-0.5 w-3 bg-[#6cb6ff]" /> {t(m.seuAgora)}</span>
        </span>
        <span>{t(m.nv, { n: fmtInt(hi) })}</span>
      </div>
    </div>
  );
}

/** Aba "Vale a pena?": troco o meu Pokémon de agora por este candidato? (porte do pokeidleguide.io, aba Comprar). */
export function WorthTab() {
  const t = useT();
  const nav = useMarketNav();
  const accs = useOnlineAccounts();
  const [acc, setAcc] = useState<string>("");
  useEffect(() => {
    if ((!acc || !accs.some((a) => a.key === acc)) && accs.length) setAcc(accs[0].key);
  }, [accs, acc]);
  const mine = useAsync<PokemonSheet>(() => actions.sheet(acc), [acc], { skip: !acc });
  const names = useAsync(() => marketApi.pokemonNames(), []);

  // candidato: o anúncio que veio da vitrine (com a ficha) ou o formulário
  const fromListing = nav.listing?.tipo === "pokemon" && nav.listing.ficha?.stats ? nav.listing : null;
  const [useListing, setUseListing] = useState(!!fromListing);
  useEffect(() => setUseListing(!!fromListing), [fromListing]);
  const [form, setForm] = useState({ name: "", level: "1", iv: "96", quality: "", potencia: "1", shiny: false });

  const [result, setResult] = useState<Analise | null>(null);
  const [cand, setCand] = useState<Cand | null>(null);
  const [prog, setProg] = useState<{ f: number; fase: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const scrollResultOnPhone = () => {
    if (typeof window === "undefined" || !window.matchMedia("(max-width: 1023px)").matches) return;
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const run = async () => {
    if (!mine.data) return;
    setError(null);
    setResult(null);
    setProg({ f: 0, fase: tr(m.preparando) });
    scrollResultOnPhone();
    try {
      let c: Cand;
      if (useListing && fromListing?.ficha) {
        const fi = fromListing.ficha as Record<string, unknown> & NonNullable<typeof fromListing.ficha>;
        c = {
          speciesId: Number(fi.speciesId), level: Number(fi.level || 1), shiny: !!fi.shiny, quality: Number(fi.quality || 1), potencia: Number(fi.potencia || 1),
          stats: fi.stats as Record<string, number>, ivs: (fi.ivs ?? {}) as Record<string, number>, refino: (fi.refino ?? {}) as Record<string, number>,
          nome: fi.nome ?? null, looktype: fi.looktype ?? null,
        };
      } else {
        const id = names.data?.names.find((n) => n.name.toLowerCase() === form.name.trim().toLowerCase())?.id;
        if (!form.name.trim()) throw new Error(tr(m.escolhaEspecie));
        c = await marketApi.candidate({
          speciesId: id ?? null, name: form.name.trim(), level: Math.max(1, parseNum(form.level) ?? 1), potencia: Math.min(5, Math.max(1, parseNum(form.potencia) ?? 1)),
          quality: parseNum(form.quality, true), iv: parseNum(form.iv), shiny: form.shiny,
        });
      }
      setCand(c);
      const r = await analisar(mine.data, c, mine.data.trainerLevel, (f, fase) => setProg({ f, fase }));
      setResult(r);
      scrollResultOnPhone();
    } catch (e) {
      setError(errMsg(e));
      scrollResultOnPhone();
    } finally {
      setProg(null);
    }
  };

  const me = mine.data;
  const cmp = result?.comparacao;
  return (
    <div className="grid gap-4 lg:grid-cols-[21rem_minmax(0,1fr)]">
      <div className="h-fit space-y-3">
        <section className="card space-y-3 p-4">
          <SectionHead title={t(m.seuTitle)} hint={t(m.seuHint)} />
          {accs.length === 0 ? (
            <p className="text-sm text-mute">{t(m.nenhumaOnline)}</p>
          ) : (
            <select className="field w-full" value={acc} onChange={(e) => setAcc(e.target.value)} aria-label={t(m.conta)}>
              {accs.map((a) => (
                <option key={a.key} value={a.key}>{a.nick}</option>
              ))}
            </select>
          )}
          {mine.error ? (
            <p className="text-sm text-warning">{mine.error}</p>
          ) : me ? (
            <div className="flex items-center gap-3 rounded-well bg-tile p-2">
              <PokemonSprite looktype={me.looktype} species={me.speciesId} size={48} />
              <div className="min-w-0">
                <p className="flex items-center gap-1 font-semibold">{me.nome}{me.shiny && <ShinyMark />}</p>
                <p className="tnum text-xs text-mute">{t(m.meLine, { lv: fmtInt(me.level), p: me.potencia, q: fmtDec(me.quality, 2), tr: fmtInt(me.trainerLevel) })}</p>
              </div>
            </div>
          ) : acc ? (
            <p className="text-sm text-mute">{t(m.carregando)}</p>
          ) : null}
        </section>

        <section className="card space-y-3 p-4">
          <SectionHead title={t(m.candTitle)} hint={t(m.candHint)} />
          {fromListing && (
            <div className="flex gap-1 rounded-full bg-tile p-0.5 text-xs font-semibold" role="group" aria-label={t(m.candTitle)}>
              {[true, false].map((v) => (
                <button key={String(v)} type="button" aria-pressed={useListing === v} className={`flex-1 rounded-full px-3 py-1.5 ${useListing === v ? "bg-raised text-fg" : "text-mute"}`} onClick={() => setUseListing(v)}>
                  {v ? t(m.doAnuncio) : t(m.aMao)}
                </button>
              ))}
            </div>
          )}
          {useListing && fromListing?.ficha ? (
            <div className="flex items-center gap-3 rounded-well bg-tile p-2">
              <PokemonSprite looktype={fromListing.ficha.looktype} species={fromListing.ficha.speciesId} size={48} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 font-semibold">{fromListing.ficha.nome}{fromListing.ficha.shiny && <ShinyMark />}</p>
                <p className="tnum text-xs text-mute">{t(m.listingLine, { lv: fmtInt(fromListing.ficha.level ?? 1), p: fromListing.ficha.potencia ?? 1, iv: fromListing.ficha.ivTotal ?? "—" })}</p>
              </div>
              <Money v={fromListing.preco} moeda={fromListing.moeda} short className="font-semibold" />
            </div>
          ) : (
            <div className="space-y-2">
              <input className="field w-full" list="mkt-worth-species" placeholder={t(m.especie)} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label={t(m.especieCand)} />
              <datalist id="mkt-worth-species">
                {(names.data?.names ?? []).map((n) => (
                  <option key={n.id} value={n.name} />
                ))}
              </datalist>
              <div className="grid grid-cols-2 gap-2">
                {([
                  ["level", m.nivel], ["iv", m.ivTotal], ["quality", m.qualidade], ["potencia", m.potencia],
                ] as const).map(([k, l]) => (
                  <label key={k} className="space-y-1">
                    <span className="label block text-xs">{t(l)}</span>
                    <input className="field w-full tnum" inputMode={k === "quality" ? "decimal" : "numeric"} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value.replace(k === "quality" ? /[^\d.,]/g : /\D/g, "") })} />
                  </label>
                ))}
              </div>
              <Check2 checked={form.shiny} onChange={(v) => setForm({ ...form, shiny: v })}>✨ Shiny</Check2>
              <p className="text-[11px] text-mute">{t(m.semFicha)}</p>
            </div>
          )}
          <button className="btn w-full" data-active="true" disabled={!me || !!prog} onClick={() => void run()}>
            <Scale className="size-4" /> {prog ? t(m.simulando) : t(m.valeAPena)}
          </button>
        </section>
      </div>

      <div ref={resultRef} className="min-w-0 scroll-mt-4 space-y-4">
        {prog ? (
          <div className="card space-y-2 p-6">
            <p className="text-sm font-semibold">{prog.fase}…</p>
            <div className="h-2 overflow-hidden rounded-full bg-tile">
              <div className="h-full rounded-full bg-brand transition-[width] duration-200" style={{ width: `${Math.round(prog.f * 100)}%` }} />
            </div>
            <p className="text-xs text-mute">{t(m.cadaDegrau)}</p>
          </div>
        ) : error ? (
          <p className="card p-4 text-sm text-warning">{error}</p>
        ) : result && cmp && cand ? (
          <>
            <section className="card grid items-center gap-4 p-4 sm:grid-cols-[auto_1fr] sm:p-5">
              <Gauge value={result.nota} label={mensagem(result.nota)} />
              <div className="space-y-1 text-sm">
                <p>
                  <b>{cand.nome ?? t(m.oCandidato)}</b> {result.acima ? t(m.acima, { n: fmtInt(cand.level) }) : cand.level === result.atual.nivel ? t(m.mesmoNivel, { n: fmtInt(cand.level) }) : t(m.subindo, { de: fmtInt(cand.level), ate: fmtInt(result.atual.nivel) })}{" "}
                  {t(m.rende, { x: Number.isFinite(cmp.potencial) ? `${fmtDec(cmp.potencial, 2)}×` : "—" })}
                </p>
                <p className="text-mute">
                  {t(m.escala)}
                </p>
              </div>
            </section>

            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <KpiCard label={t(m.xpSeu)} value={fmtShort(result.atual.xpH)} sub={result.atual.hunt ? t(m.naHunt, { nome: result.atual.hunt.nome }) : t(m.semHunt)} />
              <KpiCard label={t(m.xpDele, { n: fmtInt(result.trilha.at(-1)!.nivel) })} value={fmtShort(result.trilha.at(-1)!.xpH)} sub={result.trilha.at(-1)!.hunt ? t(m.naHunt, { nome: result.trilha.at(-1)!.hunt!.nome }) : t(m.semHunt)} tone={cmp.ganhoH > 0 ? "up" : cmp.ganhoH < 0 ? "down" : "flat"} />
              <KpiCard label={t(m.empataNivel)} value={cmp.empate ? fmtInt(Math.round(cmp.empate.nivel)) : t(m.nunca)} sub={cmp.empate ? (cmp.empate.horas > 0 ? t(m.depoisDe, { h: horas(cmp.empate.horas) }) : t(m.jaRende)) : t(m.naoAlcanca)} />
              <KpiCard label={t(m.sePaga)} value={horas(cmp.horasRetorno)} sub={!cmp.empate ? t(m.naoPaga) : cmp.xpPerdido ? t(m.xpDeixado, { xp: fmtShort(cmp.xpPerdido) }) : t(m.semXpPerdido)} />
            </div>

            {result.trilha.length > 1 && <section className="card space-y-3 p-4 sm:p-5">
              <SectionHead title={t(m.trilhaTitle)} hint={t(m.trilhaHint, { h: horas(cmp.horasAteNivelAtual) })} />
              <TrailChart a={result} />
            </section>}

            {result.etapas.length > 0 && (
              <section className="card overflow-hidden">
                <div className="p-4"><SectionHead title={t(m.rotaTitle)} hint={t(m.rotaHint)} /></div>
                <table className="w-full text-sm">
                  <thead className="border-y border-line bg-tile/60 text-[11px] uppercase tracking-wider text-mute">
                    <tr>
                      <th className="px-4 py-2 text-left font-semibold">{t(m.hunt)}</th>
                      <th className="px-4 py-2 text-right font-semibold">{t(m.niveis)}</th>
                      <th className="px-4 py-2 text-right font-semibold">{t(m.tempo)}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {result.etapas.map((e, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2">{e.hunt?.nome ?? <span className="text-mute">{t(m.nenhumaViavel)}</span>}</td>
                        <td className="tnum px-4 py-2 text-right">{fmtInt(e.de)} → {fmtInt(e.ate)}</td>
                        <td className="tnum px-4 py-2 text-right">{horas(e.horas)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            <p className="flex items-start gap-2 text-xs text-mute">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {t(m.rodape)}
              </span>
            </p>
          </>
        ) : (
          <div className="card p-8 text-center text-sm text-mute">
            <p className="font-semibold text-fg">{t(m.vazioTitle)}</p>
            <p className="mt-1">{t(m.vazioText)}</p>
          </div>
        )}
      </div>
    </div>
  );
}
