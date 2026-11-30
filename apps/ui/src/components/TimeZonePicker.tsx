/**
 * Escolha do fuso horário: combobox acessível com busca (em pt/en/es e sem exigir acento) + listbox ao digitar.
 * A primeira opção, valor "", segue o fuso do computador.
 */
import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useEscape } from "@/lib/escape";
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
  abrirLista: { pt: "Abrir lista de fusos horários", en: "Open time zone list", es: "Abrir lista de zonas horarias" },
});

/** Alguns fusos comuns, caso o motor não liste todos (Intl.supportedValuesOf). */
const FALLBACK = ["America/Sao_Paulo", "America/Manaus", "America/New_York", "America/Los_Angeles", "Europe/Lisbon", "Europe/Madrid", "UTC"];

/** Nomes localizados (pt/en/es) para cidades comuns, usados no rótulo e na busca sem exigir inglês nem acento. */
const CITY_NAMES: Record<string, { pt?: string; en?: string; es?: string }> = {
  // Brasil
  "America/Sao_Paulo": { pt: "São Paulo", en: "São Paulo", es: "São Paulo" },
  "America/Belem": { pt: "Belém", en: "Belém", es: "Belén" },
  "America/Maceio": { pt: "Maceió", en: "Maceió", es: "Maceió" },
  "America/Cuiaba": { pt: "Cuiabá", en: "Cuiabá", es: "Cuiabá" },
  "America/Santarem": { pt: "Santarém", en: "Santarém", es: "Santarém" },
  "America/Araguaina": { pt: "Araguaína", en: "Araguaína", es: "Araguaína" },
  "America/Eirunepe": { pt: "Eirunepé", en: "Eirunepé", es: "Eirunepé" },
  "America/Noronha": { pt: "Fernando de Noronha", en: "Fernando de Noronha", es: "Fernando de Noronha" },
  // Américas
  "America/New_York": { pt: "Nova York", es: "Nueva York" },
  "America/Los_Angeles": { es: "Los Ángeles" },
  "America/Mexico_City": { pt: "Cidade do México", en: "Mexico City", es: "Ciudad de México" },
  "America/Bogota": { pt: "Bogotá", en: "Bogotá", es: "Bogotá" },
  "America/Asuncion": { pt: "Assunção", en: "Asunción", es: "Asunción" },
  "America/Montevideo": { pt: "Montevidéu" },
  "America/Panama": { pt: "Panamá", en: "Panamá", es: "Panamá" },
  "America/Havana": { es: "La Habana" },
  "America/Cancun": { pt: "Cancún", en: "Cancún", es: "Cancún" },
  "America/Cordoba": { pt: "Córdoba", en: "Córdoba", es: "Córdoba" },
  "America/Tucuman": { pt: "Tucumán", en: "Tucumán", es: "Tucumán" },
  "America/Guatemala": { pt: "Cidade da Guatemala", es: "Ciudad de Guatemala" },
  // Europa
  "Europe/Lisbon": { pt: "Lisboa", es: "Lisboa" },
  "Atlantic/Azores": { pt: "Açores", es: "Azores" },
  "Europe/London": { pt: "Londres", es: "Londres" },
  "Europe/Madrid": { pt: "Madri", es: "Madrid" },
  "Europe/Paris": { es: "París" },
  "Europe/Berlin": { pt: "Berlim", es: "Berlín" },
  "Europe/Rome": { pt: "Roma", es: "Roma" },
  "Europe/Milan": { pt: "Milão", es: "Milán" },
  "Europe/Amsterdam": { pt: "Amsterdã", es: "Ámsterdam" },
  "Europe/Brussels": { pt: "Bruxelas", es: "Bruselas" },
  "Europe/Zurich": { pt: "Zurique", es: "Zúrich" },
  "Europe/Vienna": { pt: "Viena", es: "Viena" },
  "Europe/Prague": { pt: "Praga", es: "Praga" },
  "Europe/Warsaw": { pt: "Varsóvia", es: "Varsovia" },
  "Europe/Athens": { pt: "Atenas", es: "Atenas" },
  "Europe/Moscow": { pt: "Moscou", es: "Moscú" },
  "Europe/Istanbul": { pt: "Istambul", es: "Estambul" },
  "Europe/Stockholm": { pt: "Estocolmo", es: "Estocolmo" },
  "Europe/Copenhagen": { pt: "Copenhague", es: "Copenhague" },
  "Europe/Helsinki": { pt: "Helsinque" },
  "Europe/Dublin": { es: "Dublín" },
  "Europe/Bucharest": { pt: "Bucareste", es: "Bucarest" },
  "Europe/Budapest": { pt: "Budapeste" },
  "Europe/Belgrade": { pt: "Belgrado", es: "Belgrado" },
  "Europe/Kyiv": { pt: "Kiev", es: "Kiev" },
  // Ásia, África e Oceania
  "Asia/Tokyo": { pt: "Tóquio", es: "Tokio" },
  "Asia/Seoul": { pt: "Seul", es: "Seúl" },
  "Asia/Shanghai": { pt: "Xangai", es: "Shanghái" },
  "Asia/Singapore": { pt: "Singapura", es: "Singapur" },
  "Asia/Bangkok": { pt: "Bangcoc" },
  "Asia/Kolkata": { pt: "Calcutá", es: "Calcuta" },
  "Asia/Jerusalem": { pt: "Jerusalém", es: "Jerusalén" },
  "Asia/Dubai": { es: "Dubái" },
  "Asia/Jakarta": { pt: "Jacarta", es: "Yakarta" },
  "Asia/Taipei": { pt: "Taipé", es: "Taipéi" },
  "Australia/Sydney": { es: "Sídney" },
  "Africa/Cairo": { es: "El Cairo" },
  "Africa/Johannesburg": { pt: "Joanesburgo", es: "Johannesburgo" },
  "Atlantic/Cape_Verde": { pt: "Cabo Verde", es: "Cabo Verde" },
};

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

/** Nome da cidade no idioma atual (pt/en/es), com fallback para o identificador IANA. */
export function displayCity(tz: string, loc: string): string {
  const lang = loc.slice(0, 2) as "pt" | "en" | "es";
  return CITY_NAMES[tz]?.[lang] ?? cityOf(tz);
}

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
      const city = displayCity(id, loc);
      const aliases = Object.values(CITY_NAMES[id] ?? {}).join(" ");
      const label = `${city}${name && !name.startsWith("GMT") ? ` · ${name}` : ""} (${fmtOffset(offsetMin)})`;
      return { id, label, offsetMin, search: strip(`${id} ${cityOf(id)} ${aliases} ${name} ${fmtOffset(offsetMin)}`) };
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
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEscape(() => {
    setOpen(false);
    setQ("");
  }, open);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setQ("");
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const systemZone = useMemo(() => zones.find((z) => z.id === systemTz), [zones, systemTz]);
  const systemLabel = useMemo(() => {
    const city = displayCity(systemTz, loc);
    const off = fmtOffset(systemZone?.offsetMin ?? offsetOf(systemTz));
    return t(m.sistema, { tz: `${city} (${off})` });
  }, [systemTz, systemZone, loc, t]);

  const systemOption = useMemo<Zone>(
    () => ({
      id: "",
      label: systemLabel,
      offsetMin: systemZone?.offsetMin ?? 0,
      search: strip(`${systemLabel} ${systemZone?.search ?? systemTz}`),
    }),
    [systemLabel, systemZone, systemTz],
  );

  const selectedLabel = useMemo(() => {
    if (!value) return systemLabel;
    return zones.find((z) => z.id === value)?.label ?? value;
  }, [value, zones, systemLabel]);

  const options = useMemo(() => {
    const needle = strip(q.trim());
    if (!needle) return [systemOption, ...zones];
    const hit = zones.filter((z) => z.search.includes(needle));
    return systemOption.search.includes(needle) ? [...hit, systemOption] : hit;
  }, [zones, q, systemOption]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[activeIdx] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, open]);

  const openPicker = () => {
    setQ("");
    const idx = options.findIndex((o) => o.id === value);
    setActiveIdx(idx >= 0 ? idx : 0);
    setOpen(true);
  };

  const select = (tz: string) => {
    onChange(tz);
    setOpen(false);
    setQ("");
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        openPicker();
        return;
      }
      if (options.length > 0) setActiveIdx((i) => (i + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        openPicker();
        return;
      }
      if (options.length > 0) setActiveIdx((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      const target = options[activeIdx] ?? options[0];
      if (target) select(target.id);
    } else if (e.key === "Tab" && open) {
      setOpen(false);
      setQ("");
    }
  };

  const activeOpt = open && options[activeIdx] ? `${listId}-opt-${activeIdx}` : undefined;

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
          setQ("");
        }
      }}
    >
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 size-4 text-mute" aria-hidden />
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOpt}
          aria-label={t(m.fusoLabel)}
          className="field w-full pl-9 pr-9"
          type="text"
          value={open ? q : selectedLabel}
          placeholder={open ? t(m.buscar) : undefined}
          onFocus={openPicker}
          onClick={() => !open && openPicker()}
          onChange={(e) => {
            if (!open) setOpen(true);
            setQ(e.target.value);
            setActiveIdx(0);
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={t(m.abrirLista)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) {
              setOpen(false);
              setQ("");
            } else {
              inputRef.current?.focus();
              openPicker();
            }
          }}
          className="absolute right-1.5 flex size-7 items-center justify-center rounded text-mute hover:text-fg"
        >
          <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={t(m.fusoLabel)}
          className="dialog absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto p-1"
        >
          {options.length === 0 ? (
            <li className="px-3 py-2 text-sm text-mute">{t(m.nenhum)}</li>
          ) : (
            options.map((z, idx) => {
              const selected = z.id === value;
              const active = idx === activeIdx;
              return (
                <li
                  key={z.id || "__system"}
                  id={`${listId}-opt-${idx}`}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => select(z.id)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm transition-colors ${
                    active ? "bg-raised text-fg" : selected ? "bg-tile text-fg" : "text-fg hover:bg-raised"
                  }`}
                >
                  <span className="min-w-0 truncate">{z.label}</span>
                  {selected && <Check className="size-4 shrink-0 text-brand" aria-hidden />}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
