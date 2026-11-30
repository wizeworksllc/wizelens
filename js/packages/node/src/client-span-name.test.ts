import { expect, it } from "vitest";
import { sanitizeClientSpan } from "./client-spans.js";

// A span a page or an add-on posts (`api/ingest`, `client-spans`) keeps no query and no secret in its name.
const span = (name: string) => ({ traceId: "a".repeat(32), spanId: "b".repeat(16), name, startMs: 1 });

it("stores a posted span's name with no query and no secret", () => {
  const token = ["eyJib2FyZElkIjoiYi0xIn0", "c2lnbmF0dXJlLW9mLXRoZS10aWNrZXQ"].join(".");
  expect(sanitizeClientSpan(span(`fetch /m/${token}?w=640`), [])?.name).toBe("fetch /m/[redacted:signed-token]");
  expect(sanitizeClientSpan(span("pageview /reset?code=x"), [])?.name).toBe("pageview /reset");
  expect(sanitizeClientSpan(span("pageview /orders/{id}"), [])?.name).toBe("pageview /orders/{id}");
});
