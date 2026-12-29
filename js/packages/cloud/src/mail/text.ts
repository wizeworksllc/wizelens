import type { Block, EmailContent, EmailSection } from "./content.js";
import { theme } from "./theme.js";

const block = (b: Block): string => {
  if (b.kind === "facts") return b.rows.map((r) => `${r.label}: ${r.value}`).join("\n");
  if (b.kind === "stats") return b.items.map((s) => `${s.label}: ${s.value}${s.change ? ` (${s.change})` : ""}`).join("\n");
  if (b.kind === "list") return [b.title, ...b.items.map((i) => `- ${i.text}${i.meta ? ` (${i.meta})` : ""}`)].join("\n");
  if (b.kind === "table") return b.rows.map(([first, ...rest]) => `- ${first?.text}: ${rest.map((c, i) => `${b.head[i + 1]} ${c.text}`).join(" · ")}`).join("\n");
  return b.text;
};

const section = (s: EmailSection): string[] => [`== ${s.title} ==`, ...(s.url ? [s.url] : []), "", ...s.blocks.flatMap((b) => [block(b), ""])];

/** The plain-text version. Each link sits on its own line, so mail apps keep it whole. */
export function textOf(c: EmailContent): string {
  const action = c.action ? [`${c.action.label}:`, c.action.url, ""] : [];
  const stop = c.unsubscribe ? [`${c.unsubscribe.label}:`, c.unsubscribe.url] : [];
  return [c.heading, "", ...c.blocks.flatMap((b) => [block(b), ""]), ...(c.sections ?? []).flatMap(section), ...action, "--", c.footer, ...stop, theme.company, ""].join("\n");
}
