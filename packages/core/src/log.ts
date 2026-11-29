/** Minimal leveled logger, one per module name. Never log tokens or passwords. */
export type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

let threshold: Level = (process.env.LOG_LEVEL as Level) || "info";
type Sink = (level: Level, name: string, msg: string, extra: unknown[]) => void;

const defaultSink: Sink = (level, name, msg, extra) => {
  const t = new Date().toTimeString().slice(0, 8);
  const line = `${t} ${level.toUpperCase().padEnd(5)} [${name}] ${msg}`;
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line, ...extra);
};
let sink: Sink = defaultSink;

export function setLogLevel(level: Level): void {
  threshold = level;
}
export function setLogSink(s: Sink | null): void {
  sink = s ?? defaultSink;
}

export interface Logger {
  debug(msg: string, ...extra: unknown[]): void;
  info(msg: string, ...extra: unknown[]): void;
  warn(msg: string, ...extra: unknown[]): void;
  error(msg: string, ...extra: unknown[]): void;
  /** log.exception(): error + stack of the given error */
  exception(msg: string, err?: unknown): void;
}

/** Python logging-style "%s"/"%d"/"%.1f" placeholders, consumed from `extra`. */
function format(msg: string, extra: unknown[]): [string, unknown[]] {
  if (!extra.length || !msg.includes("%")) return [msg, extra];
  let i = 0;
  const out = msg.replace(/%(-?\d*)(?:\.(\d+))?([sdfr%])/g, (m, width: string, prec: string, conv: string) => {
    if (conv === "%") return "%";
    if (i >= extra.length) return m;
    const v = extra[i++];
    let s: string;
    if (conv === "d") s = String(Math.trunc(Number(v)));
    else if (conv === "f") s = Number(v).toFixed(prec ? Number(prec) : 6);
    else s = typeof v === "string" ? v : v instanceof Error ? v.message : JSON.stringify(v) ?? String(v);
    const w = Number(width || 0);
    return w < 0 ? s.padEnd(-w) : s.padStart(w);
  });
  return [out, extra.slice(i)];
}

export function createLogger(name: string): Logger {
  const emit = (level: Level, msg: string, extra: unknown[]) => {
    if (ORDER[level] < ORDER[threshold]) return;
    const [m, rest] = format(msg, extra);
    sink(level, name, m, rest);
  };
  return {
    debug: (m, ...e) => emit("debug", m, e),
    info: (m, ...e) => emit("info", m, e),
    warn: (m, ...e) => emit("warn", m, e),
    error: (m, ...e) => emit("error", m, e),
    exception: (m, err) => emit("error", m, err === undefined ? [] : [err]),
  };
}
