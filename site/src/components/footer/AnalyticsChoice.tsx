"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const key = "wl.analytics.v1";
const container = "GTM-58VT4QK8";
type Choice = "yes" | "no";

function readChoice() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function enableAnalytics() {
  const win = window as Window & { dataLayer?: unknown[] };
  const layer = (win.dataLayer ??= []);
  // The Google tag reads commands as arguments objects. Set consent before GTM starts.
  function gtag(..._args: unknown[]) {
    layer.push(arguments);
  }
  gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  layer.push({ "gtm.start": Date.now(), event: "gtm.js" });
}

function stopAnalytics() {
  // Unmounting a script alone leaves its listeners running.
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (name === "_ga" || name === "_ga_JPHWBWYBP7") {
      document.cookie = `${name}=; Max-Age=0; Path=/`;
      document.cookie = `${name}=; Max-Age=0; Path=/; Domain=wizelens.com`;
    }
  }
  window.location.reload();
}

function useAnalyticsConsent() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(false);
  const started = useRef(false);

  function start() {
    if (started.current || window.location.origin !== "https://wizelens.com") return;
    started.current = true;
    enableAnalytics();
    setActive(true);
  }

  useEffect(() => {
    function sync() {
      const saved = readChoice();
      if (saved === "yes") start();
      else if (started.current) stopAnalytics();
      setOpen(saved !== "yes" && saved !== "no");
    }
    function onStorage(event: StorageEvent) {
      if (event.key === key || event.key === null) sync();
    }
    function onRestore(event: PageTransitionEvent) {
      if (event.persisted) sync();
    }
    sync();
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onRestore);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onRestore);
    };
  }, []);

  function choose(value: Choice) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // With storage disabled, keep this choice for the current page only.
    }
    if (value === "yes") start();
    else if (started.current) stopAnalytics();
    setOpen(false);
  }
  return { open, active, setOpen, choose };
}

export function AnalyticsChoice() {
  const { open, active, setOpen, choose } = useAnalyticsConsent();
  const preferences = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  function save(value: Choice) {
    choose(value);
    if (panel.current?.contains(document.activeElement)) preferences.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <button ref={preferences} type="button" className="wl-analytics-link" aria-expanded={open}
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
        }}>
        Analytics settings
      </button>
      {open && createPortal(
        <section className="wl-analytics" aria-labelledby="wl-analytics-title" tabIndex={-1} ref={panel}>
          <h2 id="wl-analytics-title">Website analytics</h2>
          <p>May we use Google Analytics cookies to see which pages people visit and which links they follow?
            You can change your choice in the footer. <a href="/privacy/">Privacy policy</a></p>
          <div>
            <button type="button" onClick={() => save("no")}>{active ? "Turn off analytics" : "No thanks"}</button>
            <button type="button" onClick={() => save("yes")}>{active ? "Keep analytics on" : "Allow analytics"}</button>
          </div>
        </section>, document.body)}
      {active && <Script id="wl-analytics-gtm" src={`https://www.googletagmanager.com/gtm.js?id=${container}`} />}
    </>
  );
}
