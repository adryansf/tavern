import { CheckCircle2, RefreshCw, Sparkles, Target, XCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PokemonSprite, ShinyMark } from "@/components/Sprites";
import { actions, type CaptureRow, type CapturesResponse } from "@/lib/actions";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { fmtShort } from "@/lib/utils";
import { locale, msgs, tr, useT } from "@/lib/i18n";

const m = msgs({
  haS: { pt: "{clock} (há {n}s)", en: "{clock} ({n}s ago)", es: "{clock} (hace {n}s)" },
  haMin: { pt: "{clock} (há {n}min)", en: "{clock} ({n}min ago)", es: "{clock} (hace {n}min)" },
  haH: { pt: "{clock} (há {n}h)", en: "{clock} ({n}h ago)", es: "{clock} (hace {n}h)" },
  erro: { pt: "Erro ao carregar capturas", en: "Error loading catches", es: "Error al cargar capturas" },
  capturados: { pt: "Capturados", en: "Caught", es: "Capturados" },
  deTentativas: { pt: "de {n} tentativas", en: "of {n} attempts", es: "de {n} intentos" },
  taxa: { pt: "Taxa de sucesso", en: "Success rate", es: "Tasa de éxito" },
  escaparam: { pt: "{n} escaparam", en: "{n} escaped", es: "{n} escaparon" },
  shinies: { pt: "Shinies", en: "Shinies", es: "Shinies" },
  capTent: { pt: "capturados / tentados", en: "caught / attempted", es: "capturados / intentados" },
  bolas: { pt: "Bolas usadas", en: "Balls used", es: "Balls usadas" },
  bolaTitle: {
    pt: "{ball}: {c} capturas em {u} lançamentos",
    en: "{ball}: {c} catches in {u} throws",
    es: "{ball}: {c} capturas en {u} lanzamientos",
  },
  filtrar: { pt: "Filtrar por conta", en: "Filter by account", es: "Filtrar por cuenta" },
  todas: { pt: "Todas as contas", en: "All accounts", es: "Todas las cuentas" },
  buscar: { pt: "Buscar Pokémon, bola ou hunt…", en: "Search Pokémon, ball or hunt…", es: "Buscar Pokémon, ball o hunt…" },
  soCapturados: { pt: "Só capturados", en: "Caught only", es: "Solo capturados" },
  soShiny: { pt: "Só Shiny", en: "Shiny only", es: "Solo shiny" },
  atualizar: { pt: "Atualizar lista", en: "Refresh list", es: "Actualizar lista" },
  carregando: { pt: "Carregando histórico de capturas…", en: "Loading catch history…", es: "Cargando historial de capturas…" },
  nenhuma: {
    pt: "Nenhuma captura registrada ainda para este filtro.",
    en: "No catches recorded for this filter yet.",
    es: "Aún no hay capturas registradas para este filtro.",
  },
  cadaLancamento: {
    pt: "Cada lançamento de bola das suas contas fica salvo automaticamente aqui.",
    en: "Every ball throw from your accounts is saved here automatically.",
    es: "Cada lanzamiento de ball de tus cuentas se guarda aquí automáticamente.",
  },
  nv: { pt: "Nv.{n}", en: "Lv.{n}", es: "Nv.{n}" },
  capturado: { pt: "Capturado", en: "Caught", es: "Capturado" },
  escapou: { pt: "Escapou", en: "Escaped", es: "Escapó" },
});

function fmtTime(ts: number) {
  const d = new Date(ts);
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const clock = d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  if (diff < 60) return tr(m.haS, { clock, n: diff });
  const mins = Math.floor(diff / 60);
  if (mins < 60) return tr(m.haMin, { clock, n: mins });
  const h = Math.floor(mins / 60);
  if (h < 24) return tr(m.haH, { clock, n: h });
  return d.toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" }) + " " + clock;
}

const CELL = "flex min-w-0 flex-col gap-1.5 px-3 py-3 sm:px-5 sm:py-4";
const BIG = "tnum font-display text-2xl font-bold leading-none tracking-tight sm:text-[2rem]";

const prettySlug = (s?: string | null) =>
  s ? s.replace(/[_-]+/g, " ").replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase()) : "";

/** `account` vem do filtro de conta do cabeçalho (aba Capturas); `fixedAccount` trava numa conta só. */
export function CapturesView({ fixedAccount, account: headerAccount, compact = false }: { fixedAccount?: string; account?: string; compact?: boolean }) {
  const t = useT();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const [account, setAccount] = useState(fixedAccount ?? "all");
  const [onlyCaught, setOnlyCaught] = useState(false);
  const [onlyShiny, setOnlyShiny] = useState(false);
  const [query, setQuery] = useState("");
  const [data, setData] = useState<CapturesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const effectiveAccount = fixedAccount ?? headerAccount ?? account;

  const load = useCallback(async () => {
    try {
      const res = await actions.captures({
        account: effectiveAccount,
        onlyCaught,
        onlyShiny,
        limit: compact ? 80 : 250,
      });
      setData(res);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr(m.erro));
    } finally {
      setLoading(false);
    }
  }, [effectiveAccount, onlyCaught, onlyShiny, compact]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(t);
  }, [load]);

  const filtered = useMemo(() => {
    const items = data?.items ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.name.toLowerCase().includes(q) ||
        it.nick.toLowerCase().includes(q) ||
        (it.ballName ?? "").toLowerCase().includes(q) ||
        (it.huntSlug ?? "").toLowerCase().includes(q),
    );
  }, [data, query]);

  const st = data?.stats;

  return (
    <div className={compact ? "space-y-3" : "space-y-3 sm:space-y-4"}>
      {/* Resumo estatístico */}
      {st && (
        <div className="card grid grid-cols-2 overflow-hidden sm:grid-cols-4">
          <div className={CELL}>
            <div className="text-xs font-medium text-mute sm:text-sm">{t(m.capturados)}</div>
            <div className={`${BIG} text-success`}>{fmtShort(st.caught)}</div>
            <div className="tnum text-xs text-mute">{t(m.deTentativas, { n: fmtShort(st.total) })}</div>
          </div>
          <div className={`${CELL} border-l border-line`}>
            <div className="text-xs font-medium text-mute sm:text-sm">{t(m.taxa)}</div>
            <div className={`${BIG} text-fg`}>{st.rate.toFixed(1)}%</div>
            <div className="tnum text-xs text-mute">{t(m.escaparam, { n: fmtShort(st.failed) })}</div>
          </div>
          <div className={`${CELL} border-t border-line sm:border-l sm:border-t-0`}>
            <div className="text-xs font-medium text-mute sm:text-sm">{t(m.shinies)}</div>
            <div className={`${BIG} text-[#c89bff]`}>
              {st.shinyCaught}
              <span className="font-sans text-sm font-medium text-mute">/{st.shinySeen}</span>
            </div>
            <div className="text-xs text-mute">{t(m.capTent)}</div>
          </div>
          <div className={`${CELL} border-l border-t border-line sm:border-t-0`}>
            <div className="text-xs font-medium text-mute sm:text-sm">{t(m.bolas)}</div>
            <div className="mt-0.5 flex flex-wrap gap-1">
              {st.byBall.length > 0 ? (
                st.byBall.map((b) => (
                  <span
                    key={b.ballId}
                    className="tnum rounded-full bg-tile px-2 py-0.5 text-xs font-medium"
                    title={t(m.bolaTitle, { ball: b.ballName, c: b.caught, u: b.used })}
                  >
                    {b.ballName} <b className="font-semibold">{fmtShort(b.used)}</b>
                  </span>
                ))
              ) : (
                <span className="text-xs text-mute">—</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Filtros */}
      <div className={`${compact ? "" : "card p-3 sm:p-4"} space-y-3`}>
        <div className="flex flex-wrap items-center gap-2">
          {!fixedAccount && headerAccount === undefined && (
            <select
              className="field text-sm"
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              aria-label={t(m.filtrar)}
            >
              <option value="all">{t(m.todas)}</option>
              {ids.map((id) => (
                <option key={id} value={id}>
                  {accounts[id]?.nick ?? id}
                </option>
              ))}
            </select>
          )}
          <input
            className="field min-w-[160px] flex-1 text-sm"
            placeholder={t(m.buscar)}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className="btn text-xs sm:text-sm"
            data-active={onlyCaught}
            onClick={() => setOnlyCaught((v) => !v)}
          >
            <CheckCircle2 className="size-3.5" aria-hidden />
            {t(m.soCapturados)}
          </button>
          <button
            type="button"
            className="btn text-xs sm:text-sm"
            data-active={onlyShiny}
            onClick={() => setOnlyShiny((v) => !v)}
          >
            <Sparkles className="size-3.5" aria-hidden />
            {t(m.soShiny)}
          </button>
          <button type="button" className="btn text-xs sm:text-sm" onClick={() => void load()} title={t(m.atualizar)}>
            <RefreshCw className="size-3.5" aria-hidden />
          </button>
        </div>

        {error && (
          <div className="rounded-well bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
            {error}
          </div>
        )}

        {loading ? (
          <p className="py-8 text-center text-sm text-mute">{t(m.carregando)}</p>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center text-sm text-mute">
            <Target className="mb-2 size-6 opacity-60" aria-hidden />
            <p>{t(m.nenhuma)}</p>
            <p className="mt-1 text-xs">{t(m.cadaLancamento)}</p>
          </div>
        ) : (
          <ul className={`divide-y divide-line ${compact ? "max-h-[45vh] overflow-y-auto pr-1" : "-mx-3 border-t border-line sm:-mx-4"}`}>
            {filtered.map((row: CaptureRow) => (
              <li
                key={row.id}
                className={`flex items-center justify-between gap-2.5 px-3 py-2.5 sm:px-4 ${row.shiny ? "bg-[#b66bff]/[0.07]" : ""}`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex size-10 shrink-0 items-center justify-center">
                    <PokemonSprite looktype={row.looktype} species={row.pokeId} size={36} shiny={row.shiny} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold leading-tight">
                      <span className="truncate text-sm">{row.name}</span>
                      {row.shiny && <ShinyMark />}
                      {row.level != null && <span className="tnum text-xs font-medium text-mute">{t(m.nv, { n: row.level })}</span>}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                          row.success ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
                        }`}
                      >
                        {row.success ? <CheckCircle2 className="size-3" aria-hidden /> : <XCircle className="size-3" aria-hidden />}
                        {row.success ? t(m.capturado) : t(m.escapou)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-mute">
                      {!fixedAccount && <b className="font-medium text-fg">{row.nick}</b>}
                      {row.ballName && (
                        <span>
                          {row.ballName}
                          {row.chance != null ? ` (${row.chance}%)` : ""}
                        </span>
                      )}
                      {row.huntSlug && <span>· {prettySlug(row.huntSlug)}</span>}
                    </div>
                  </div>
                </div>
                <span className="tnum shrink-0 text-right text-xs text-mute">{fmtTime(row.ts)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
