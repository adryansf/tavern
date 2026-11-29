/**
 * Validação de corpo/query/caminho das rotas.
 *
 * Conversão tolerante nos casos usados pelas rotas (int aceita "12" e 3.0, bool aceita "true"/1, str só aceita
 * string, campos extras são ignorados). Dado inválido vira
 * `HttpError(422, [{type, loc, msg, input}, ...])` → corpo `{"detail": [...]}` (o painel mostra "Dados inválidos").
 *
 * Uso:
 *   const Body = { slug: F.str(), qty: F.int({ ge: 1, default: 1 }), options: opt(F.model(OptionsSchema)) };
 *   const body = validateBody(req, Body);       // tipado como Record<string, any>
 *   fieldsSet(body).has("options")              // = model_fields_set (campos enviados de fato)
 */
import { HttpError, type Req } from "@tavern/core";

type Scalar = string | number | boolean;

export interface FieldSpec {
  type: "int" | "float" | "bool" | "str" | "list" | "dict" | "any" | "model" | "literal";
  /** Valor quando o campo não vem (o campo deixa de ser obrigatório). Arrays/objetos são clonados. */
  default?: unknown;
  /** Aceita null (`X | None`). */
  nullable?: boolean;
  ge?: number;
  le?: number;
  gt?: number;
  lt?: number;
  /** Tamanho mínimo/máximo (str: caracteres; list: itens). */
  minLength?: number;
  maxLength?: number;
  /** `Literal[...]`. */
  values?: readonly Scalar[];
  /** Itens de list / valores de dict. */
  items?: FieldSpec;
  model?: Schema;
}

export type Schema = Record<string, FieldSpec>;
type Opts = Omit<FieldSpec, "type" | "items" | "model" | "values">;

export const F = {
  int: (o: Opts = {}): FieldSpec => ({ type: "int", ...o }),
  float: (o: Opts = {}): FieldSpec => ({ type: "float", ...o }),
  bool: (o: Opts = {}): FieldSpec => ({ type: "bool", ...o }),
  str: (o: Opts = {}): FieldSpec => ({ type: "str", ...o }),
  any: (o: Opts = {}): FieldSpec => ({ type: "any", ...o }),
  list: (items: FieldSpec | null = null, o: Opts = {}): FieldSpec => ({ type: "list", ...(items ? { items } : {}), ...o }),
  dict: (values: FieldSpec | null = null, o: Opts = {}): FieldSpec => ({ type: "dict", ...(values ? { items: values } : {}), ...o }),
  literal: (values: readonly Scalar[], o: Opts = {}): FieldSpec => ({ type: "literal", values, ...o }),
  model: (model: Schema, o: Opts = {}): FieldSpec => ({ type: "model", model, ...o }),
};

/** `X | None = None` */
export const opt = (s: FieldSpec): FieldSpec => ({ ...s, nullable: true, default: null });

export interface ValidationIssue {
  type: string;
  loc: (string | number)[];
  msg: string;
  input: unknown;
}

const fieldsSets = new WeakMap<object, Set<string>>();

/** `model.model_fields_set`: campos presentes no JSON recebido (mesmo que null). */
export function fieldsSet(obj: object): Set<string> {
  return fieldsSets.get(obj) ?? new Set();
}

/** `model.model_dump(exclude_unset=True)`. */
export function dumpSet(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const k of fieldsSet(obj)) out[k] = obj[k];
  return out;
}

const BOOL_TRUE = new Set(["1", "on", "t", "true", "y", "yes"]);
const BOOL_FALSE = new Set(["0", "off", "f", "false", "n", "no"]);
const clone = (v: unknown): unknown => (v !== null && typeof v === "object" ? structuredClone(v) : v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const repr = (v: Scalar) => (typeof v === "string" ? `'${v}'` : String(v));

function checkBounds(v: number, s: FieldSpec, loc: (string | number)[], out: ValidationIssue[]): boolean {
  const fail = (type: string, word: string, n: number) => {
    out.push({ type, loc, msg: `Input should be ${word} ${n}`, input: v });
    return false;
  };
  if (s.gt !== undefined && !(v > s.gt)) return fail("greater_than", "greater than", s.gt);
  if (s.ge !== undefined && !(v >= s.ge)) return fail("greater_than_equal", "greater than or equal to", s.ge);
  if (s.lt !== undefined && !(v < s.lt)) return fail("less_than", "less than", s.lt);
  if (s.le !== undefined && !(v <= s.le)) return fail("less_than_equal", "less than or equal to", s.le);
  return true;
}

function checkLen(n: number, s: FieldSpec, what: "String" | "List", loc: (string | number)[], input: unknown,
                  out: ValidationIssue[]): boolean {
  const unit = what === "String" ? "character" : "item";
  const type = what === "String" ? "string_too" : "too";
  if (s.minLength !== undefined && n < s.minLength) {
    out.push({ type: `${type}_short`, loc, input,
      msg: `${what} should have at least ${s.minLength} ${unit}${s.minLength === 1 ? "" : "s"}` });
    return false;
  }
  if (s.maxLength !== undefined && n > s.maxLength) {
    out.push({ type: `${type}_long`, loc, input,
      msg: `${what} should have at most ${s.maxLength} ${unit}${s.maxLength === 1 ? "" : "s"}` });
    return false;
  }
  return true;
}

const NO = Symbol("invalid");

/** Valida um valor contra a especificação; devolve NO (e registra o erro) se inválido. */
function check(v: unknown, s: FieldSpec, loc: (string | number)[], out: ValidationIssue[]): unknown {
  if (v === null) {
    if (s.nullable || s.type === "any") return null;
  }
  switch (s.type) {
    case "any":
      return v;
    case "int": {
      let n: number | null = null;
      if (typeof v === "boolean") n = v ? 1 : 0;
      else if (typeof v === "number") {
        if (!Number.isFinite(v) || !Number.isInteger(v)) {
          out.push({ type: "int_from_float", loc, msg: "Input should be a valid integer, got a number with a fractional part", input: v });
          return NO;
        }
        n = v;
      } else if (typeof v === "string") {
        const t = v.trim();
        if (/^[-+]?\d+$/.test(t) || /^[-+]?\d+\.0*$/.test(t)) {
          const parsed = parseInt(t, 10);
          if (Number.isFinite(parsed)) n = parsed;
        }
        if (n === null) {
          out.push({ type: "int_parsing", loc, msg: "Input should be a valid integer, unable to parse string as an integer", input: v });
          return NO;
        }
      } else {
        out.push({ type: "int_type", loc, msg: "Input should be a valid integer", input: v });
        return NO;
      }
      return checkBounds(n, s, loc, out) ? n : NO;
    }
    case "float": {
      let n: number | null = null;
      if (typeof v === "boolean") n = v ? 1 : 0;
      else if (typeof v === "number" && Number.isFinite(v)) n = v;
      else if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) n = Number(v);
      else {
        out.push({ type: typeof v === "string" ? "float_parsing" : "float_type", loc,
          msg: typeof v === "string" ? "Input should be a valid number, unable to parse string as a number" : "Input should be a valid number", input: v });
        return NO;
      }
      return checkBounds(n, s, loc, out) ? n : NO;
    }
    case "bool": {
      if (typeof v === "boolean") return v;
      if (v === 0 || v === 1) return v === 1;
      if (typeof v === "string") {
        const t = v.trim().toLowerCase();
        if (BOOL_TRUE.has(t)) return true;
        if (BOOL_FALSE.has(t)) return false;
      }
      out.push({ type: typeof v === "string" || typeof v === "number" ? "bool_parsing" : "bool_type", loc,
        msg: "Input should be a valid boolean", input: v });
      return NO;
    }
    case "str": {
      if (typeof v !== "string") {
        out.push({ type: "string_type", loc, msg: "Input should be a valid string", input: v });
        return NO;
      }
      return checkLen([...v].length, s, "String", loc, v, out) ? v : NO;
    }
    case "literal": {
      const vals = s.values ?? [];
      const hit = vals.find((x) => x === v || (typeof x === "number" && typeof v === "string" && String(x) === v.trim()));
      if (hit === undefined) {
        const list = vals.map(repr);
        const txt = list.length <= 1 ? list.join("") : `${list.slice(0, -1).join(", ")} or ${list[list.length - 1]}`;
        out.push({ type: "literal_error", loc, msg: `Input should be ${txt}`, input: v });
        return NO;
      }
      return hit;
    }
    case "list": {
      if (!Array.isArray(v)) {
        out.push({ type: "list_type", loc, msg: "Input should be a valid list", input: v });
        return NO;
      }
      const res: unknown[] = [];
      let bad = false;
      v.forEach((x, i) => {
        const r = s.items ? check(x, s.items, [...loc, i], out) : x;
        if (r === NO) bad = true;
        else res.push(r);
      });
      if (bad) return NO;
      return checkLen(res.length, s, "List", loc, v, out) ? res : NO;
    }
    case "dict": {
      if (!isObj(v)) {
        out.push({ type: "dict_type", loc, msg: "Input should be a valid dictionary", input: v });
        return NO;
      }
      if (!s.items) return v;
      const res: Record<string, unknown> = {};
      let bad = false;
      for (const [k, x] of Object.entries(v)) {
        const r = check(x, s.items, [...loc, k], out);
        if (r === NO) bad = true;
        else res[k] = r;
      }
      return bad ? NO : res;
    }
    case "model": {
      if (!isObj(v)) {
        out.push({ type: "model_attributes_type", loc, msg: "Input should be a valid dictionary or object to extract fields from", input: v });
        return NO;
      }
      return checkModel(v, s.model ?? {}, loc, out);
    }
  }
}

function checkModel(v: Record<string, unknown>, schema: Schema, loc: (string | number)[], out: ValidationIssue[]): unknown {
  const res: Record<string, unknown> = {};
  const set = new Set<string>();
  let bad = false;
  for (const [key, spec] of Object.entries(schema)) {
    if (!Object.hasOwn(v, key) || v[key] === undefined) {
      if ("default" in spec) res[key] = clone(spec.default);
      else {
        out.push({ type: "missing", loc: [...loc, key], msg: "Field required", input: v });
        bad = true;
      }
      continue;
    }
    set.add(key);
    const r = check(v[key], spec, [...loc, key], out);
    if (r === NO) bad = true;
    else res[key] = r;
  }
  if (bad) return NO;
  fieldsSets.set(res, set);
  return res;
}

/** Valida um objeto inteiro; lança HttpError(422) com todos os erros. */
export function validate(input: unknown, schema: Schema, loc: (string | number)[] = ["body"]): Record<string, any> {
  const out: ValidationIssue[] = [];
  const r = check(input, { type: "model", model: schema }, loc, out);
  if (r === NO) throw new HttpError(422, out);
  return r as Record<string, any>;
}

/**
 * Corpo JSON da requisição. `optional: true`: corpo opcional (sem corpo → null). Sem corpo num modelo obrigatório → 422 "Field required" em ["body"].
 */
export function validateBody(req: Req, schema: Schema, o: { optional: true }): Record<string, any> | null;
export function validateBody(req: Req, schema: Schema, o?: { optional?: false }): Record<string, any>;
export function validateBody(req: Req, schema: Schema, o: { optional?: boolean } = {}): Record<string, any> | null {
  const body = req.body;
  if (body === undefined || body === null || body === "") {
    if (o.optional) return null;
    throw new HttpError(422, [{ type: "missing", loc: ["body"], msg: "Field required", input: null }]);
  }
  return validate(body, schema, ["body"]);
}

/** Parâmetros de query (ex.: `pagina` inteiro, `moeda` numa lista fixa). Valores chegam como string. */
export function validateQuery(req: Req, schema: Schema): Record<string, any> {
  return validate(req.query ?? {}, schema, ["query"]);
}

/** Parâmetro de caminho inteiro (ex.: `:acc_id`) → 422 se não for inteiro. */
export function pathInt(req: Req, name: string): number {
  const out: ValidationIssue[] = [];
  const r = check(req.params[name], { type: "int" }, ["path", name], out);
  if (r === NO) throw new HttpError(422, out);
  return r as number;
}
