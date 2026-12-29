import { Body, Container, Head, Heading, Hr, Html, Link, Preview, Section, Text } from "@react-email/components";
import { Action, BlockView, Header, SectionView } from "./blocks.js";
import type { EmailContent } from "./content.js";
import { theme } from "./theme.js";

const footerText = { margin: "0 0 4px", fontSize: "12px", lineHeight: "18px", color: theme.muted };

// Phones: less space at the sides, and a wide table leaves one column out.
const PHONE_CSS = "@media (max-width:480px){.wl-pad{padding-left:16px!important;padding-right:16px!important}.wl-phone-hide{display:none!important}}";

/** The frame every email shares: a light page, one white card with a top stripe in the tone's color, the header, the body, and the footer under the card. */
export function EmailLayout({ content: c }: { content: EmailContent }) {
  const width = `${c.sections ? theme.wideWidth : theme.width}px`;
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
        {c.sections && <style>{PHONE_CSS}</style>}
      </Head>
      <Preview>{c.preview}</Preview>
      <Body style={{ margin: 0, padding: "32px 12px", background: theme.page, fontFamily: theme.sans }}>
        <Container style={{ maxWidth: width, background: theme.card, border: `1px solid ${theme.line}`, borderTop: `4px solid ${theme.tone[c.tone]}`, borderRadius: theme.radius }}>
          <Header tone={c.tone} />
          <Section className="wl-pad" style={{ padding: "8px 32px 8px" }}>
            <Heading as="h1" style={{ margin: "16px 0", fontSize: "26px", lineHeight: "32px", fontWeight: 800, letterSpacing: "-0.02em", color: theme.ink }}>
              {c.heading}
            </Heading>
            {c.blocks.map((b, i) => (
              <BlockView key={i} block={b} />
            ))}
            {c.action && !c.sections && <Action action={c.action} />}
          </Section>
          {c.sections?.map((s, i) => <SectionView key={i} section={s} />)}
          {c.action && c.sections && (
            <Section className="wl-pad" style={{ padding: "16px 32px 0", borderTop: `1px solid ${theme.line}` }}>
              <Action action={c.action} />
            </Section>
          )}
        </Container>
        <Container className="wl-pad" style={{ maxWidth: width, padding: "16px 32px 0" }}>
          <Text style={footerText}>{c.footer}</Text>
          {c.unsubscribe && (
            <Text style={footerText}>
              <Link href={c.unsubscribe.url} style={{ color: theme.muted, textDecoration: "underline" }}>
                {c.unsubscribe.label}
              </Link>
            </Text>
          )}
          <Hr style={{ margin: "12px 0", borderColor: theme.line }} />
          <Text style={footerText}>
            <Link href={theme.homeUrl} style={{ color: theme.muted }}>
              {theme.company}
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
