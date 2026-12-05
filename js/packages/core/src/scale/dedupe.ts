// Needs that ask the same thing under different ids run once; every id gets the same answer.
import type { Need, NeedResults } from "./needs.js";

const BUCKET = { groups: "groups", series: "series", list: "lists", trace: "traces" } as const satisfies Record<Need["type"], keyof NeedResults>;

/** What a need asks, without its id: equal text means equal rows. Keys are sorted so build order does not matter. */
function askOf(n: Need): string {
  const { id: _id, ...rest } = n;
  return JSON.stringify(rest, (_k, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
}

export interface Deduped {
  unique: Need[];
  /** A need left out, and the id whose answer it takes. */
  copies: { from: string; to: string; bucket: keyof NeedResults }[];
}

export function dedupeNeeds(needs: readonly Need[]): Deduped {
  const first = new Map<string, Need>();
  const out: Deduped = { unique: [], copies: [] };
  for (const n of needs) {
    const ask = askOf(n);
    const seen = first.get(ask);
    if (!seen) (first.set(ask, n), out.unique.push(n));
    else if (seen.id !== n.id) out.copies.push({ from: seen.id, to: n.id, bucket: BUCKET[n.type] });
  }
  return out;
}

/** The answers with every left-out id filled from the need it repeated. */
export function withCopies(r: NeedResults, copies: Deduped["copies"]): NeedResults {
  if (copies.length === 0) return r;
  const out: NeedResults = { groups: { ...r.groups }, series: { ...r.series }, lists: { ...r.lists }, traces: { ...r.traces } };
  for (const c of copies) {
    const bucket = out[c.bucket] as Record<string, unknown>;
    if (c.from in bucket) bucket[c.to] = bucket[c.from];
  }
  return out;
}
