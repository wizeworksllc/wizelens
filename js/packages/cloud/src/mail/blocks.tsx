import { Button, Column, Heading, Img, Link, Row, Section, Text } from "@react-email/components";
import type { Block, Cell, EmailContent, EmailSection, Stat } from "./content.js";
import { theme } from "./theme.js";

const textStyle = { margin: "0 0 16px", fontSize: "15px", lineHeight: "24px", color: theme.body };
const noteStyle = { margin: "0 0 16px", fontSize: "13px", lineHeight: "20px", color: theme.muted };

/** The mark, its center dot in the tone's color, and the word mark. */
export function Header({ tone }: { tone: EmailContent["tone"] }) {
  return (
    <Section className="wl-pad" style={{ padding: "24px 32px 0" }}>
      <Row>
        <Column style={{ width: "32px" }}>
          <Img src={theme.markUrl[tone]} width="28" height="28" alt="" style={{ display: "block" }} />
        </Column>
        <Column>
          <Text style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: theme.ink, letterSpacing: "-0.01em" }}>
            WizeLens
          </Text>
        </Column>
      </Row>
    </Section>
  );
}

function Facts({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <Section style={{ margin: "0 0 16px", padding: "12px 16px", background: theme.factsBg, borderRadius: "8px" }}>
      {rows.map((r) => (
        <Row key={r.label}>
          <Column style={{ width: "40%", padding: "4px 0", fontSize: "13px", color: theme.muted }}>{r.label}</Column>
          <Column style={{ padding: "4px 0", fontSize: "13px", color: theme.ink, fontFamily: theme.mono }}>{r.value}</Column>
        </Row>
      ))}
    </Section>
  );
}

/** Up to 3 numbers per row, each with its change in the tone's color. */
function Stats({ items }: { items: Stat[] }) {
  const rows = Array.from({ length: Math.ceil(items.length / 3) }, (_, i) => items.slice(i * 3, i * 3 + 3));
  return (
    <Section style={{ margin: "0 0 16px" }}>
      {rows.map((row, i) => (
        <Row key={i}>
          {row.map((s) => (
            <Column key={s.label} style={{ width: "33%", padding: "8px 8px 8px 0", verticalAlign: "top" }}>
              <Text style={{ margin: 0, fontSize: "12px", color: theme.muted }}>{s.label}</Text>
              <Text style={{ margin: "2px 0 0", fontSize: "20px", fontWeight: 700, color: theme.ink, letterSpacing: "-0.01em" }}>{s.value}</Text>
              {s.change && <Text style={{ margin: "2px 0 0", fontSize: "12px", color: s.tone ? theme.toneText[s.tone] : theme.muted }}>{s.change}</Text>}
            </Column>
          ))}
        </Row>
      ))}
    </Section>
  );
}

function List({ title, items }: { title: string; items: { text: string; meta?: string }[] }) {
  return (
    <Section style={{ margin: "0 0 16px" }}>
      <Text style={{ margin: "0 0 8px", fontSize: "13px", fontWeight: 700, color: theme.ink }}>{title}</Text>
      {items.map((item, i) => (
        <Row key={i} style={{ borderTop: `1px solid ${theme.line}` }}>
          <Column style={{ padding: "8px 8px 8px 0", fontSize: "13px", color: theme.body, fontFamily: theme.mono, wordBreak: "break-word", overflowWrap: "anywhere" }}>{item.text}</Column>
          <Column style={{ width: "30%", padding: "8px 0", fontSize: "13px", color: theme.muted, textAlign: "right" }}>{item.meta ?? ""}</Column>
        </Row>
      ))}
    </Section>
  );
}

/** A plain HTML table: names on the left, numbers on the right. */
function Table({ head, rows, phoneHide }: { head: string[]; rows: Cell[][]; phoneHide?: number }) {
  const cls = (i: number) => (i === phoneHide ? "wl-phone-hide" : undefined);
  const align = (i: number) => (i === 0 ? "left" : "right");
  return (
    <table width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", margin: "0 0 16px", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={h} scope="col" className={cls(i)} align={align(i)} style={{ padding: "0 0 8px 8px", ...(i === 0 && { paddingLeft: 0 }), fontSize: "13px", fontWeight: 500, color: theme.muted }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, r) => (
          <tr key={r}>
            {row.map((c, i) => (
              <td key={i} className={cls(i)} align={align(i)} style={{ padding: "10px 0 10px 8px", ...(i === 0 && { paddingLeft: 0 }), borderTop: `1px solid ${theme.line}`, fontSize: "14px", lineHeight: "20px", fontWeight: i === 0 || c.tone === "bad" ? 700 : 400, color: c.tone ? theme.toneText[c.tone] : theme.body }}>
                {c.url ? <Link href={c.url} style={{ color: theme.ink, textDecoration: "none" }}>{c.text}</Link> : c.text}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A titled part of a long email, with its "Open" link on the right. */
export function SectionView({ section: s }: { section: EmailSection }) {
  return (
    <Section className="wl-pad" style={{ padding: "24px 32px 8px", borderTop: `1px solid ${theme.line}` }}>
      <Row style={{ marginBottom: "12px" }}>
        <Column>
          <Heading as="h2" style={{ margin: 0, fontSize: "18px", lineHeight: "24px", fontWeight: 700, letterSpacing: "-0.01em", color: theme.ink }}>{s.title}</Heading>
        </Column>
        {s.url && <Column align="right" style={{ width: "60px" }}><Link href={s.url} style={{ fontSize: "14px", fontWeight: 600, color: theme.accent }}>Open</Link></Column>}
      </Row>
      {s.blocks.map((b, i) => (
        <BlockView key={i} block={b} />
      ))}
    </Section>
  );
}

/** One body block. A new block kind needs a case here and in text.ts. */
export function BlockView({ block }: { block: Block }) {
  if (block.kind === "facts") return <Facts rows={block.rows} />;
  if (block.kind === "stats") return <Stats items={block.items} />;
  if (block.kind === "list") return <List title={block.title} items={block.items} />;
  if (block.kind === "table") return <Table head={block.head} rows={block.rows} phoneHide={block.phoneHide} />;
  return <Text style={block.kind === "note" ? noteStyle : textStyle}>{block.text}</Text>;
}

/** The one button, with the link written out below it for mail apps that hide buttons. */
export function Action({ action }: { action: NonNullable<EmailContent["action"]> }) {
  return (
    <Section style={{ margin: "8px 0 24px" }}>
      <Button href={action.url} style={{ background: theme.accent, color: theme.accentText, fontSize: "15px", fontWeight: 600, padding: "12px 20px", borderRadius: "8px" }}>
        {action.label}
      </Button>
      <Text style={{ ...noteStyle, margin: "16px 0 0", wordBreak: "break-all" }}>
        Or open this link: <Link href={action.url} style={{ color: theme.accent }}>{action.url}</Link>
      </Text>
    </Section>
  );
}
