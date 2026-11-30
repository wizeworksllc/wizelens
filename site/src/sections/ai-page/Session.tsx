"use client";

import { Transcript } from "@/sections/ai/Transcript";
import { SESSION } from "./beats";

const Connector = ({ on }: { on: boolean }) => (
  <code>Claude · connector WizeLens · <b className={on ? "wl-tr-true" : "wl-tr-false"}>{on ? "https://mcp.wizelens.com" : "not connected"}</b></code>
);

// The real Claude session from the hero, with its source and a caption like a screenshot's.
export function Session() {
  return (
    <figure className="wl-ft-figure wl-ai-session">
      <Transcript beats={SESSION} config={(on) => <Connector on={on} />} />
      <figcaption>
        <span className="wl-ft-src">RocketEase · production<br />Claude, November 2026</span>
        <p>A real session. Claude asked WizeLens three questions about RocketEase and came back with two loops to fix. The results are trimmed. Nothing else is changed.</p>
      </figcaption>
    </figure>
  );
}
