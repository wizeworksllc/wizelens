// Conditions on a rollup or hist table: the scope, the kind, and the key filter.
import { KEY_SEP, type RollupKind } from "../kinds.js";
import { type KeyFilter, lowerAscii } from "../needs.js";
import { lit, type SqlSource, type SqlText, scopeWhere } from "./dialect.js";
import { keyIn, unlabeledFilter } from "./rollup-keys.js";

/** The key's first part after a prefix of `skip` characters. */
function headOf(q: SqlText, skip: number): string {
  if (q.d.name === "ch") return `splitByChar(${q.p(KEY_SEP)}, ${skip ? `substringUTF8(key, ${lit(skip + 1)})` : "key"})[1]`;
  const rest = skip ? `substr(key, ${lit(skip + 1)})` : "key";
  if (q.d.name === "pg") return `split_part(${rest}, ${q.p(KEY_SEP)}, 1)`;
  return `substr(${rest}, 1, instr(${rest}, ${q.p(KEY_SEP)}) - 1)`;
}

/** Conditions on a rollup or hist table for the scope, the kind, and the key filter. */
export function kindWhere(q: SqlText, src: SqlSource, kind: RollupKind, filter: KeyFilter | undefined): string[] {
  const out = [...scopeWhere(q, src.scope), `kind = ${q.p(kind)}`];
  const { f, where } = unlabeledFilter(q, src, kind, filter);
  out.push(...where);
  if (f?.prefix !== undefined) out.push(q.startsWith("key", f.prefix));
  if (f?.keys) out.push(keyIn(q, src, kind, f.keys));
  if (f?.heads) out.push(q.in(headOf(q, [...(f.prefix ?? "")].length), f.heads));
  for (const t of f?.contains ?? []) out.push(q.contains("lower(key)", lowerAscii(t)));
  if (f?.exclude?.length) out.push(`NOT ${keyIn(q, src, kind, f.exclude)}`);
  if (f?.parts) {
    const pieces = f.parts.flatMap((p, i) => (i ? [KEY_SEP, p] : [p]));
    out.push(q.matches("key", pieces), `length(key) - length(replace(key, ${q.p(KEY_SEP)}, '')) = ${lit(f.parts.length - 1)}`);
  }
  return out;
}
