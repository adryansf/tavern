/**
 * Escolha do fuso horário: busca + lista com cidade, nome do fuso e diferença para UTC
 * (ex.: "São Paulo · Horário de Brasília (UTC−03:00)"). A primeira opção, valor "", segue o fuso do computador.
 */
import { useMemo, useState } from "react";
import { locale, msgs, useT } from "@/lib/i18n";

const m = msgs({
  sistema: {
    pt: "Fuso do computador: {tz}",
    en: "This computer's time zone: {tz}",
    es: "Zona del equipo: {tz}",
  },
  buscar: { pt: "Buscar cidade ou fuso…", en: "Search city or time zone…", es: "Buscar ciudad o zona…" },
  nenhum: { pt: "Nenhum fuso encontrado", en: "No time zone found", es: "Ninguna zona encontrada" },
  fusoLabel: { pt: "Fuso horário", en: "Time zone", es: "Zona horaria" },
});

/** Alguns fusos comuns, caso o motor não liste todos (Intl.supportedValuesOf). */
const FALLBACK = ["America/Sao_Paulo", "America/Manaus", "America/New_York", "America/Los_Angeles", "Europe/Lisbon", "Europe/Madrid", "UTC"];

interface Zone {
  id: string;
  label: string;
  offsetMin: number;
  search: string;
}

const strip = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Diferença para UTC (em minutos) de um fuso agora, pelo "GMT-3" / "GMT+5:30" do Intl. */
function offsetOf(tz: string): number {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    const mt = part.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    return mt ? (mt[1] === "-" ? -1 : 1) * (Number(mt[2]) * 60 + Number(mt[3] ?? 0)) : 0;
  } catch {
    return 0;
  }
}

export const fmtOffset = (min: number) => {
  const sign = min < 0 ? "−" : "+";
  const a = Math.abs(min);
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
};

/** "America/Argentina/Buenos_Aires" → "Buenos Aires". */
const cityOf = (tz: string) => tz.split("/").pop()!.replace(/_/g, " ");

export function buildZones(loc: string): Zone[] {
  let ids: string[];
  try {
    ids = (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone");
  } catch {
    ids = FALLBACK;
  }
  if (!ids.includes("UTC")) ids = [...ids, "UTC"];
  const generic = (tz: string) => {
    try {
      return new Intl.DateTimeFormat(loc, { timeZone: tz, timeZoneName: "longGeneric" })
        .formatToParts(new Date())
        .find((p) => p.type === "timeZoneName")?.value ?? "";
    } catch {
      return "";
    }
  };
  return ids
    .map((id) => {
      const offsetMin = offsetOf(id);
      const name = generic(id);
      const city = cityOf(id);
      const label = `${city}${name && !name.startsWith("GMT") ? ` · ${name}` : ""} (${fmtOffset(offsetMin)})`;
      return { id, label, offsetMin, search: strip(`${id} ${city} ${name} ${fmtOffset(offsetMin)}`) };
    })
    .sort((a, b) => a.offsetMin - b.offsetMin || a.label.localeCompare(b.label));
}

export function TimeZonePicker({
  value,
  systemTz,
  onChange,
}: {
  /** IANA escolhido, ou "" para seguir o fuso do computador. */
  value: string;
  systemTz: string;
  onChange: (tz: string) => void;
}) {
  const t = useT();
  const loc = locale();
  const zones = useMemo(() => buildZones(loc), [loc]);
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const needle = strip(q.trim());
    const hit = needle ? zones.filter((z) => z.search.includes(needle)) : zones;
    // A opção escolhida continua na lista mesmo fora da busca (o select precisa dela para exibir o valor).
    return value && !hit.some((z) => z.id === value) ? [...zones.filter((z) => z.id === value), ...hit] : hit;
  }, [zones, q, value]);

  return (
    <div className="space-y-2">
      <input
        className="field w-full"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t(m.buscar)}
        aria-label={t(m.buscar)}
      />
      <select className="field w-full" value={value} onChange={(e) => onChange(e.target.value)} aria-label={t(m.fusoLabel)}>
        <option value="">{t(m.sistema, { tz: `${cityOf(systemTz)} (${fmtOffset(zones.find((z) => z.id === systemTz)?.offsetMin ?? offsetOf(systemTz))})` })}</option>
        {shown.length === 0 ? (
          <option disabled value="__none">{t(m.nenhum)}</option>
        ) : (
          shown.map((z) => (
            <option key={z.id} value={z.id}>
              {z.label}
            </option>
          ))
        )}
      </select>
    </div>
  );
}
