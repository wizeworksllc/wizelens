// Signing in the iPhone, iPad, and Watch apps: the dashboard hands a one-time code to the app, and the app trades it for a session of its own.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";

/** The app makes its session here, from a sign-in the cloud already checked (auth/sso-required.ts lets it through). */
export const APP_SESSION_PATH = "/wizelens/app-session";
const CODE_MS = 2 * 60_000;
/** A sha256 in base64url. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
/** PKCE verifiers, RFC 7636. */
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

const sha = (text: string) => createHash("sha256").update(text).digest("base64url");
const nameOf = (code: string) => `app-sign-in:${sha(code)}`;
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const refused = () => new APIError("UNAUTHORIZED", { message: "This sign-in is not valid any more. Sign in from the app again." });

interface Waiting {
  challenge: string;
  /** The browser session that approved it. It must still be live when the app asks. */
  token: string;
}

/** `POST /wizelens/app-code`: the signed-in person lets the app in. The code works once, for two minutes, and only with the app's own verifier. */
const codeEndpoint = () =>
  createAuthEndpoint("/wizelens/app-code", { method: "POST", use: [sessionMiddleware] }, async (ctx) => {
    const challenge = (ctx.body as { challenge?: unknown } | undefined)?.challenge;
    if (typeof challenge !== "string" || !CHALLENGE.test(challenge)) throw new APIError("BAD_REQUEST", { message: "Open this page from the WizeLens app." });
    const code = randomBytes(32).toString("base64url");
    const value: Waiting = { challenge, token: ctx.context.session.session.token };
    await ctx.context.internalAdapter.createVerificationValue({ identifier: nameOf(code), value: JSON.stringify(value), expiresAt: new Date(Date.now() + CODE_MS) });
    return ctx.json({ code });
  });

/** `POST /wizelens/app-session`: the code and its verifier for a session, sent as the session cookie. It counts as signed in when the browser did, so it is no "recent sign-in" by itself. */
const sessionEndpoint = () =>
  createAuthEndpoint(APP_SESSION_PATH, { method: "POST" }, async (ctx) => {
    const { code, verifier } = (ctx.body ?? {}) as { code?: unknown; verifier?: unknown };
    if (typeof code !== "string" || typeof verifier !== "string" || !VERIFIER.test(verifier)) throw refused();
    const adapter = ctx.context.internalAdapter;
    const row = await adapter.consumeVerificationValue(nameOf(code));
    if (!row || new Date(row.expiresAt).getTime() < Date.now()) throw refused();
    const waiting = JSON.parse(row.value) as Waiting;
    if (!same(sha(verifier), waiting.challenge)) throw refused();
    const from = await adapter.findSession(waiting.token);
    if (!from || new Date(from.session.expiresAt).getTime() < Date.now()) throw refused();
    const session = await adapter.createSession(from.user.id, false, { createdAt: new Date(from.session.createdAt) });
    if (!session) throw refused();
    await setSessionCookie(ctx, { session, user: from.user }, false);
    return ctx.json({ userId: from.user.id });
  });

export function appSignInPlugin(): BetterAuthPlugin {
  return {
    id: "wizelens-app-sign-in",
    endpoints: { wizelensAppCode: codeEndpoint(), wizelensAppSession: sessionEndpoint() },
    rateLimit: [{ pathMatcher: (path: string) => path.startsWith("/wizelens/app-"), window: 60, max: 20 }],
  } as BetterAuthPlugin;
}
