// Signing in the WizeLens app for iPhone and iPad: the app opens this dashboard, and gets a one-time code back at its own address.
import { auth } from "./account";

const KEY = "wl-app-sign-in";
const KEEP_MS = 10 * 60_000;
/** The app's own address. The code goes nowhere else, and only the app that started the sign-in can use it. */
const RETURN = "wizelens://signed-in";

/** The page to come back to while the person signs in. Session storage: two-step sign-in opens another page in this tab. */
export const pendingAppSignIn = {
  get: (): string | null => {
    try {
      const { href, atMs } = JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as { href?: string; atMs?: number };
      return href && Date.now() - (atMs ?? 0) < KEEP_MS ? href : null;
    } catch {
      return null;
    }
  },
  set: (href: string | null): void => {
    try {
      if (href) sessionStorage.setItem(KEY, JSON.stringify({ href, atMs: Date.now() }));
      else sessionStorage.removeItem(KEY);
    } catch {
      // Storage can be off; the person then starts again from the app.
    }
  },
};

/** Make the code for the app's challenge, and hand it over. */
export async function letAppIn(challenge: string, state: string): Promise<void> {
  const { code } = await auth((c) => c.$fetch<{ code: string }>("/wizelens/app-code", { method: "POST", body: { challenge } }));
  pendingAppSignIn.set(null);
  window.location.assign(`${RETURN}?${new URLSearchParams({ code, state }).toString()}`);
}
