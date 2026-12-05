// A checked access token's claims, kept for a few seconds: one agent call checks it once, not on every call.
import { createHash } from "node:crypto";

const KEEP_MS = 30_000;
const MAX = 2_000;

type Claims = Record<string, unknown>;
/** Keyed by the token's hash, so no token stays in memory. Only good answers are kept. */
const kept = new Map<string, { claims: Claims; until: number }>();

const keyOf = (token: string) => createHash("sha256").update(token).digest("base64url");

/** The claims, from a check in the last 30 s (never past the token's own `exp`), or from `check`. */
export async function verifiedClaims(token: string, now: number, check: () => Promise<Claims | null>): Promise<Claims | null> {
  const k = keyOf(token);
  const hit = kept.get(k);
  if (hit && hit.until > now) return hit.claims;
  kept.delete(k);
  const claims = await check();
  if (!claims) return null;
  const exp = typeof claims.exp === "number" ? claims.exp * 1000 : Infinity;
  if (kept.size >= MAX) kept.clear();
  kept.set(k, { claims, until: Math.min(now + KEEP_MS, exp) });
  return claims;
}

/** For tests. */
export function forgetVerified(): void {
  kept.clear();
}
