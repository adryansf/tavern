import { motion } from "framer-motion";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Coin } from "@/components/ui";
import { Notice } from "@/components/SettingsView";
import { useEscape } from "@/lib/escape";
import { type Moeda } from "@/lib/market";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { fmtInt, fmtShort } from "@/lib/utils";
import { locale, msgs, tr, useT } from "@/lib/i18n";

const m = msgs({
  erro: { pt: "Erro inesperado", en: "Unexpected error", es: "Error inesperado" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  tudo: { pt: "Tudo", en: "All", es: "Todo" },
  moeda: { pt: "Moeda", en: "Currency", es: "Moneda" },
  tentar: { pt: "Tentar de novo", en: "Try again", es: "Intentar de nuevo" },
  carregando: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  nenhumaOnline: { pt: "Nenhuma conta online", en: "No accounts online", es: "Ninguna cuenta en línea" },
  todas: { pt: "Todas as contas", en: "All accounts", es: "Todas las cuentas" },
  anterior: { pt: "‹ Anterior", en: "‹ Previous", es: "‹ Anterior" },
  pagina: { pt: "Página {n}", en: "Page {n}", es: "Página {n}" },
  proxima: { pt: "Próxima ›", en: "Next ›", es: "Siguiente ›" },
  semPontos: { pt: "Ainda não há pontos suficientes para o gráfico.", en: "Not enough points for the chart yet.", es: "Aún no hay suficientes puntos para el gráfico." },
  grafico: { pt: "Gráfico de preços", en: "Price chart", es: "Gráfico de precios" },
  hoje: { pt: "Hoje", en: "Today", es: "Hoy" },
  ontem: { pt: "Ontem", en: "Yesterday", es: "Ayer" },
  min: { pt: "mín.", en: "min", es: "mín." },
  max: { pt: "máx.", en: "max", es: "máx." },
  minimo: { pt: "{label} mínimo", en: "Minimum {label}", es: "{label} mínimo" },
  maximo: { pt: "{label} máximo", en: "Maximum {label}", es: "{label} máximo" },
});

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : tr(m.erro));

/** Chamada assíncrona com carregando/erro e recarga (opcionalmente periódica). */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], opts: { every?: number; skip?: boolean } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!opts.skip);
  const seq = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const load = useCallback(async (silent = false) => {
    const mine = ++seq.current;
    if (!silent) setLoading(true);
    try {
      const r = await fnRef.current();
      if (mine === seq.current) {
        setData(r);
        setError(null);
      }
    } catch (e) {
      if (mine === seq.current) setError(errMsg(e));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (opts.skip) return;
    setData(null);
    void load();
    if (!opts.every) return;
    const t = setInterval(() => void load(true), opts.every);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, opts.skip, opts.every]);

  return { data, error, loading, reload: () => load(), setData };
}

/** Relógio que atualiza a cada segundo (contagem regressiva dos anúncios). */
export function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

/** Valor em Gold sai em `text-coin`, a não ser que quem chama já escolha outra cor de texto. */
const HAS_TONE = /(^|\s)(!?)text-(fg|mute|coin|success|danger|brand|warning|info|inherit|current)(\/\d+)?(\s|$)/;

export function Money({ v, moeda, short = false, className = "" }: { v: number | null | undefined; moeda: Moeda; short?: boolean; className?: string }) {
  const t = useT();
  if (v == null) return <span className="text-mute">—</span>;
  const tone = moeda === "gold" && !HAS_TONE.test(className) ? "text-coin" : "";
  return (
    <span className={`inline-flex items-center gap-1 tnum ${tone} ${className}`} title={`${fmtInt(v)} ${moeda === "orb" ? t(m.gemas) : t(m.gold)}`}>
      <Coin kind={moeda === "orb" ? "gem" : "gold"} size={14} />
      {short ? fmtShort(v) : fmtInt(v)}
    </span>
  );
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <div className="space-y-2">
      <Notice tone="warn">{error}</Notice>
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          {t(m.tentar)}
        </button>
      )}
    </div>
  );
}

export function Loading({ text }: { text?: string }) {
  const t = useT();
  return <p className="card p-6 text-center text-sm text-mute">{text ?? t(m.carregando)}</p>;
}

/** Escolhe a conta que consulta/compra (só as online). O valor é o número da conta (acc1 → 1). */
export function useOnlineAccounts() {
  const ids = useAccountIds();
  const map = useAccountsMap();
  return ids
    .filter((i) => map[i]?.status === "online")
    .map((i) => ({ id: Number(i.replace(/\D/g, "")), key: i, nick: map[i]?.nick ?? i, gold: map[i]?.gold ?? 0, gems: map[i]?.gems ?? 0 }));
}

/** Escolhe a conta. Com `allowAll`, o valor 0 significa "todas as contas". */
export function AccountPicker({ value, onChange, label: labelProp, allowAll = false }: { value: number | undefined; onChange: (v: number | undefined) => void; label?: string; allowAll?: boolean }) {
  const t = useT();
  const label = labelProp ?? t(m.conta);
  const accs = useOnlineAccounts();
  useEffect(() => {
    if (value === undefined && accs.length) onChange(allowAll ? 0 : accs[0].id);
    else if (value !== undefined && value !== 0 && accs.length && !accs.some((a) => a.id === value)) onChange(accs[0].id);
  }, [accs, value, onChange, allowAll]);
  if (!accs.length) return <span className="text-sm text-mute">{t(m.nenhumaOnline)}</span>;
  return (
    <label className="flex items-center gap-2">
      {label && <span className="text-sm font-semibold text-mute">{label}</span>}
      <select className="field" value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))} aria-label={label || t(m.conta)}>
        {allowAll && <option value={0}>{t(m.todas)}</option>}
        {accs.map((a) => (
          <option key={a.id} value={a.id}>
            {a.nick}
          </option>
        ))}
      </select>
    </label>
  );
}

export type MoedaSel = Moeda | "all";

/** Botão de um seletor segmentado: neutro, o escolhido ganha um tom mais claro (o rosa fica para a ação principal). */
const SEG_BTN =
  "inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold text-mute transition-colors duration-150 hover:text-fg data-[on=true]:bg-raised data-[on=true]:text-fg sm:flex-none sm:px-3.5 sm:text-sm";

/** Abas de texto com um traço rosa embaixo da escolhida (o mesmo jeito das abas do topo). */
export function Tabs<T extends string>({ id, value, onChange, options, label, rule = true, className = "" }: { id: string; value: T; onChange: (v: T) => void; options: { id: T; label: string }[]; label: string; rule?: boolean; className?: string }) {
  return (
    <div className={`flex gap-4 overflow-x-auto [scrollbar-width:none] sm:gap-5 ${rule ? "border-b border-line" : ""} ${className}`} role="tablist" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={`relative shrink-0 whitespace-nowrap pb-2.5 pt-1 text-sm font-semibold transition-colors duration-150 ${value === o.id ? "text-fg" : "text-mute hover:text-fg"}`}
        >
          {o.label}
          {value === o.id && <motion.span layoutId={`${id}-line`} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-brand" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
        </button>
      ))}
    </div>
  );
}

/** Gold e Gema empilhadas, como um baralho: a Gema por cima da moeda de ouro. */
export function CoinStack({ size = 18 }: { size?: number }) {
  return (
    <span className="relative inline-block" style={{ width: size * 1.35, height: size * 1.1 }} aria-hidden>
      <span className="absolute left-0 top-[8%] -rotate-12">
        <Coin kind="gold" size={size} />
      </span>
      <span className="absolute right-0 top-0 rotate-12">
        <Coin kind="gem" size={size} />
      </span>
    </span>
  );
}

/** Gold | Tudo | Gemas. Sem `allowAll`, só Gold e Gemas. */
export function CurrencyToggle({ value, onChange, allowAll = false, className = "w-full sm:w-fit" }: { value: MoedaSel; onChange: (m: MoedaSel) => void; allowAll?: boolean; className?: string }) {
  const t = useT();
  const opts: MoedaSel[] = allowAll ? ["gold", "all", "orb"] : ["gold", "orb"];
  return (
    <div className={`flex gap-0.5 rounded-full bg-tile p-0.5 ${className}`} role="group" aria-label={t(m.moeda)}>
      {opts.map((c) => (
        <button key={c} type="button" className={SEG_BTN} data-on={value === c} aria-pressed={value === c} onClick={() => onChange(c)}>
          {c === "all" ? <CoinStack size={16} /> : <Coin kind={c === "orb" ? "gem" : "gold"} size={16} />}
          {c === "orb" ? t(m.gemas) : c === "gold" ? t(m.gold) : t(m.tudo)}
        </button>
      ))}
    </div>
  );
}

export function Pager({ page, onPage, hasMore }: { page: number; onPage: (p: number) => void; hasMore: boolean }) {
  const t = useT();
  return (
    <div className="flex items-center justify-center gap-3 pt-1">
      <button className="btn" disabled={page <= 0} onClick={() => onPage(page - 1)}>
        {t(m.anterior)}
      </button>
      <span className="tnum text-sm text-mute">{t(m.pagina, { n: page + 1 })}</span>
      <button className="btn" disabled={!hasMore} onClick={() => onPage(page + 1)}>
        {t(m.proxima)}
      </button>
    </div>
  );
}

const dayLabel = (d: string) => d.slice(5).replace("-", "/");

/** Gráfico de linha simples em SVG: série(s) com rótulos mínimo/máximo. */
export function LineChart({ series, height = 140 }: { series: { name: string; color: string; points: { x: string; y: number }[] }[]; height?: number }) {
  const t = useT();
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) return <p className="text-sm text-mute">{t(m.semPontos)}</p>;
  const xs = Array.from(new Set(all.map((p) => p.x))).sort();
  const ys = all.map((p) => p.y);
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  const span = max - min || 1;
  const W = 600;
  const pad = 8;
  const px = (x: string) => pad + (xs.indexOf(x) / Math.max(xs.length - 1, 1)) * (W - pad * 2);
  const py = (y: number) => pad + (1 - (y - min) / span) * (height - pad * 2);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${height}`} className="h-auto w-full" role="img" aria-label={t(m.grafico)}>
        {[0, 0.5, 1].map((t) => (
          <line key={t} x1={pad} x2={W - pad} y1={pad + t * (height - pad * 2)} y2={pad + t * (height - pad * 2)} stroke="rgb(var(--line))" strokeWidth="1" />
        ))}
        {series.map((s) => (
          <polyline
            key={s.name}
            fill="none"
            stroke={s.color}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={s.points.map((p) => `${px(p.x)},${py(p.y)}`).join(" ")}
          />
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-mute">
        <span className="tnum">
          {fmtShort(min)} – {fmtShort(max)}
        </span>
        <span className="flex gap-3">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1">
              <span className="inline-block size-2 rounded-full" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </span>
        <span>
          {dayLabel(xs[0])} → {dayLabel(xs[xs.length - 1])}
        </span>
      </div>
    </div>
  );
}

export const fmtWhen = (ms: number | undefined | null) => (ms ? new Date(ms).toLocaleString(locale(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export const fmtCountdown = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s` : `${s}s`);

/** "2d 3h", "5h 10m", "12m": duração curta a partir de segundos. */
export function secondsLabel(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

/** Seletor segmentado simples (poucas opções, uma escolhida). */
export function Seg<T extends string>({ value, onChange, options, label, className = "w-full sm:w-fit" }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[]; label: string; className?: string }) {
  return (
    <div className={`flex gap-0.5 rounded-full bg-tile p-0.5 ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className={SEG_BTN} data-on={value === o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** "Hoje", "Ontem" ou 08/11 — cabeçalho de dia para listas. */
export function dayHeading(ms: number): string {
  const d = new Date(ms);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  return diff === 0 ? tr(m.hoje) : diff === 1 ? tr(m.ontem) : d.toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" });
}
export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

// ------------------------------------------------------------------ peças do novo layout do Mercado
/** Nomes dos tipos no idioma atual (veja lib/typeChart). */
export { TYPE_NAME as TYPE_PT } from "@/lib/typeChart";

/** Número decimal no formato do idioma atual ("1,25" / "1.25"), com até `d` casas. */
export const fmtDec = (n: number | null | undefined, d = 2) => (n == null ? "—" : n.toLocaleString(locale(), { maximumFractionDigits: d }));

/** Leitura de campos numéricos no formato do idioma (veja lib/utils). */
export { parseNum } from "@/lib/utils";

/** Bloco de filtro com título pequeno (painel lateral). */
export function FilterBlock({ title, hint, children, aside }: { title: string; hint?: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t border-line px-4 py-3 first:border-t-0">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-mute">{title}</p>
        {aside}
      </div>
      {children}
      {hint && <p className="text-[11px] leading-snug text-mute">{hint}</p>}
    </div>
  );
}

/** Chip liga/desliga (filtros rápidos). */
export function Chip({ on, onClick, children, title, color }: { on: boolean; onClick: () => void; children: React.ReactNode; title?: string; color?: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${on ? "border-brand bg-brand/15 text-fg" : "border-line bg-tile text-mute hover:text-fg"}`}
      style={on && color ? { borderColor: color, background: `${color}33` } : undefined}
    >
      {children}
    </button>
  );
}

/** Par mínimo/máximo num campo só. */
export function RangeField({ label, min, max, onMin, onMax, decimal = false, placeholder: placeholderProp, unit }: {
  label: string; min: string; max: string; onMin: (v: string) => void; onMax: (v: string) => void; decimal?: boolean; placeholder?: [string, string]; unit?: React.ReactNode;
}) {
  const t = useT();
  const placeholder = placeholderProp ?? [t(m.min), t(m.max)];
  const clean = (v: string) => (decimal ? v.replace(/[^\d.,]/g, "") : v.replace(/[^\d.]/g, ""));
  return (
    <div className="grid grid-cols-[minmax(4.5rem,auto)_1fr_auto_1fr] items-center gap-1.5">
      <span className="flex items-center gap-1 text-xs font-medium text-mute">{label}{unit}</span>
      <input className="field !h-8 w-full min-w-0 !px-2 text-xs tnum" inputMode={decimal ? "decimal" : "numeric"} placeholder={placeholder[0]} value={min} onChange={(e) => onMin(clean(e.target.value))} aria-label={t(m.minimo, { label })} />
      <span className="text-xs text-mute">–</span>
      <input className="field !h-8 w-full min-w-0 !px-2 text-xs tnum" inputMode={decimal ? "decimal" : "numeric"} placeholder={placeholder[1]} value={max} onChange={(e) => onMax(clean(e.target.value))} aria-label={t(m.maximo, { label })} />
    </div>
  );
}

export type SortDir = "asc" | "desc";
/** Cabeçalho de coluna que ordena a tabela (clique alterna a direção). */
export function SortTh<K extends string>({ k, sort, dir, onSort, children, className = "", align = "left" }: {
  k: K; sort: K; dir: SortDir; onSort: (k: K) => void; children: React.ReactNode; className?: string; align?: "left" | "right";
}) {
  const on = sort === k;
  return (
    <th className={`px-3 py-2 font-semibold ${align === "right" ? "text-right" : "text-left"} ${className}`} aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort(k)} className={`inline-flex items-center gap-1 whitespace-nowrap text-[11px] uppercase tracking-wider transition-colors ${on ? "text-fg" : "text-mute hover:text-fg"}`}>
        {children}
        <span aria-hidden className={`text-[9px] ${on ? "" : "opacity-30"}`}>{on && dir === "asc" ? "▲" : "▼"}</span>
      </button>
    </th>
  );
}

/** Cartão de número-chave (insights): rótulo, valor grande e uma linha de apoio. */
export function KpiCard({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "up" | "down" | "flat" }) {
  const color = tone === "up" ? "text-success" : tone === "down" ? "text-danger" : "text-fg";
  return (
    <div className="card min-w-0 px-4 py-3">
      <p className="truncate text-xs font-medium text-mute">{label}</p>
      <p className={`tnum mt-1 truncate font-display text-xl font-bold leading-tight sm:text-2xl ${color}`}>{value}</p>
      {sub && <div className="mt-0.5 truncate text-xs text-mute">{sub}</div>}
    </div>
  );
}

/** Título de seção dentro de uma aba, com descrição e ações à direita. */
export function SectionHead({ title, hint, children }: { title: string; hint?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0">
        <h3 className="section-title">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-mute">{hint}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Quantidade (não é dinheiro): número com o nome da unidade. */
export function Count({ n, one, many }: { n: number | null | undefined; one: string; many: string }) {
  if (n == null) return <span className="text-mute">—</span>;
  return (
    <span className="tnum">
      {fmtInt(n)} <span className="text-mute">{n === 1 ? one : many}</span>
    </span>
  );
}

/** Sigla ou rótulo curto que explica seu significado ao tocar/clicar, além de passar o mouse (via portal, sem cortar). */
export function AbbrTip({ label, text, className = "" }: { label: React.ReactNode; text: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipId = useId();
  const TIP_W = 240;

  useEscape(() => setOpen(false), open);

  const measure = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(TIP_W, vw - 24);
    const left = Math.max(12, Math.min(vw - w - 12, r.left + r.width / 2 - w / 2));
    const above = r.bottom + 88 > vh && r.top > 88;
    const top = above ? r.top - 6 : r.bottom + 6;
    setPos({ left, top, above });
  }, []);

  useEffect(() => {
    if (!open) return;
    measure();
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (btnRef.current?.contains(target) || tipRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", measure);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", measure);
    };
  }, [open, measure]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        title={text}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex cursor-help items-center underline decoration-dotted underline-offset-2 transition-colors hover:text-fg ${className}`}
      >
        {label}
      </button>
      {open && pos && typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tipRef}
            id={tipId}
            role="tooltip"
            style={{
              left: pos.left,
              top: pos.top,
              width: Math.min(TIP_W, window.innerWidth - 24),
              transform: pos.above ? "translateY(-100%)" : undefined,
            }}
            className="dialog fixed z-50 px-3 py-2 text-left text-xs font-normal normal-case leading-snug tracking-normal text-fg"
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  );
}
