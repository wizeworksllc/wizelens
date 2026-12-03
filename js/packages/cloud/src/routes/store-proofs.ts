import type { IncomingMessage, ServerResponse } from "node:http";

/** The files AI stores fetch to prove we own the address: ChatGPT, Gemini (Google Connected Apps), and Glama. */
export const STORE_PROOFS = ["openai-apps-challenge", "google-connected-apps", "glama.json"] as const;
export type StoreProofs = Partial<Record<(typeof STORE_PROOFS)[number], string>>;

const isProof = (name: string): name is (typeof STORE_PROOFS)[number] => (STORE_PROOFS as readonly string[]).includes(name);

/** `WIZELENS_CLOUD_STORE_PROOFS`: a JSON object of file name to body. Only known names, only text. */
export function storeProofsOf(raw: string | undefined): StoreProofs | undefined {
  if (!raw) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("WIZELENS_CLOUD_STORE_PROOFS must be a JSON object, like {\"openai-apps-challenge\":\"<token>\"}.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("WIZELENS_CLOUD_STORE_PROOFS must be a JSON object.");
  const out: StoreProofs = {};
  for (const [name, body] of Object.entries(parsed)) {
    if (!isProof(name)) throw new Error(`WIZELENS_CLOUD_STORE_PROOFS: "${name}" is not one of ${STORE_PROOFS.join(", ")}.`);
    out[name] = typeof body === "string" ? body : JSON.stringify(body);
  }
  return out;
}

/** JSON when the body is a JSON object (Google, Glama), else plain text (OpenAI's token). */
const typeOf = (body: string): string => (/^\s*\{/.test(body) ? "application/json; charset=utf-8" : "text/plain; charset=utf-8");

/** `/.well-known/<name>` for a configured proof: 200 with the exact body, never a redirect. False: not one of them. */
export function serveStoreProof(proofs: StoreProofs | undefined, req: IncomingMessage, res: ServerResponse, path: string): boolean {
  if (!proofs || (req.method !== "GET" && req.method !== "HEAD")) return false;
  const name = path.slice("/.well-known/".length);
  const body = isProof(name) ? proofs[name] : undefined;
  if (body === undefined) return false;
  res.writeHead(200, { "Content-Type": typeOf(body), "Cache-Control": "public, max-age=300" });
  res.end(req.method === "HEAD" ? undefined : body);
  return true;
}
