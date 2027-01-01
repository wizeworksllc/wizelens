import { useEffect, useState } from "react";
import { type AccountState, errorText, signOut } from "../../data/account";
import { letAppIn, pendingAppSignIn } from "../../data/app-sign-in";
import { hrefTo, type Route } from "../../routes";
import { AuthCard } from "./AuthForm";
import { AuthScreen } from "./AuthScreen";

/** `#/app-sign-in`, opened by the iPhone and iPad app: sign in, then let the app in. */
export function AppSignIn({ route, state }: { route: Route; state: AccountState }) {
  const challenge = route.query.get("challenge") ?? "";
  const appState = route.query.get("state") ?? "";
  const device = route.query.get("device") === "iPad" ? "iPad" : "iPhone";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (challenge) pendingAppSignIn.set(hrefTo("app-sign-in", [], { challenge, state: appState, device }));
  }, [challenge, appState, device]);
  if (!challenge) return <AuthCard title="Open this page from the app" intro="Start the sign-in in the WizeLens app on your iPhone or iPad." />;
  if (!state.signedIn) return <AuthScreen state={state} intro={`Sign in to use WizeLens on your ${device}.`} />;
  const go = () => {
    setBusy(true);
    setError(null);
    letAppIn(challenge, appState).catch((e: unknown) => setError(errorText(e))).finally(() => setBusy(false));
  };
  return (
    <AuthCard title={`Use WizeLens on this ${device}?`} intro={<>The app signs in as <b>{state.user?.email}</b>. You can sign it out any time under Account, Devices.</>}>
      {error && <div className="wl-banner wl-banner-error" role="alert">{error}</div>}
      <button type="button" className="wl-btn wl-btn-primary" disabled={busy} onClick={go}>{busy ? "One moment…" : "Continue"}</button>
      <button type="button" className="wl-link-btn" disabled={busy} onClick={() => void signOut()}>Use another account</button>
    </AuthCard>
  );
}
