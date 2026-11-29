import type { ReactNode } from "react";
import { Headline, riseDelay } from "@/components/ui/Headline";
import { ArrowRight } from "@/components/ui/icons";
import { Shot } from "./Shot";
import type { Shot as ShotData } from "./types";

export type Cta = { label: string; href: string };

// Puts the {code} mark in a sentence back as inline code.
export function withCode(body: string, code?: string): ReactNode {
  if (!code) return body;
  const [before, after] = body.split("{code}");
  return <>{before}<code>{code}</code>{after}</>;
}

function Ctas({ primary, secondary }: { primary: Cta; secondary: Cta }) {
  return (
    <div className="wl-hero-cta">
      <a href={primary.href} className="wl-btn wl-btn-primary">{primary.label} <ArrowRight /></a>
      <a href={secondary.href} className="wl-btn wl-btn-ghost">{secondary.label}</a>
    </div>
  );
}

// A section heading on the left and its lede on the right.
export function Head({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="wl-head wl-head-split">
      <h2 className="wl-h2 wl-ft-h2">{title}</h2>
      <p className="wl-lede">{children}</p>
    </div>
  );
}

// The top of a feature page: two headline lines, the lede and buttons, then a real screenshot or a demo.
export function FeatureHero({ lines, lede, primary, secondary, shot, children }: { lines: string[]; lede: string; primary: Cta; secondary: Cta; shot?: ShotData; children?: ReactNode }) {
  return (
    <section className="wl-ft-hero">
      <div className="wl-wrap">
        <div className="wl-ft-hero-head">
          <Headline lines={lines} />
          <div className="wl-ft-hero-sub wl-rise" style={riseDelay(0.35)}>
            <p className="wl-lede">{lede}</p>
            <Ctas primary={primary} secondary={secondary} />
          </div>
        </div>
        <div className="wl-rise" style={riseDelay(0.5)}>{shot ? <Shot shot={shot} eager /> : children}</div>
      </div>
    </section>
  );
}

// The dark band that ends a feature page.
export function FeatureClose({ title, lede, primary, secondary }: { title: string; lede: string; primary: Cta; secondary: Cta }) {
  return (
    <section className="wl-section wl-night">
      <div className="wl-wrap wl-head wl-head-split wl-ft-close">
        <h2 className="wl-h2 wl-ft-h2">{title}</h2>
        <div>
          <p className="wl-lede">{lede}</p>
          <Ctas primary={primary} secondary={secondary} />
        </div>
      </div>
    </section>
  );
}
