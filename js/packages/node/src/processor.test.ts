import { SpanKind } from "@opentelemetry/api";
import type { ReadableSpan } from "@opentelemetry/sdk-trace-base";
import { describe, expect, it } from "vitest";
import type { Span } from "@wizeworks/lens-core/internal";
import { StoreSpanProcessor, toContractSpan } from "./processor.js";
import type { TraceStore } from "./store.js";

const readable = (attributes: Record<string, string>): ReadableSpan =>
  ({
    name: "db findOne session",
    kind: SpanKind.INTERNAL,
    attributes,
    events: [],
    status: { code: 0 },
    startTime: [1, 0],
    duration: [0, 1_000_000],
    spanContext: () => ({ traceId: "a".repeat(32), spanId: "b".repeat(16), traceFlags: 1 }),
  }) as unknown as ReadableSpan;

describe("toContractSpan", () => {
  it("makes a db span from a library that sends only the operation and table", () => {
    const span = toContractSpan(readable({ "db.operation.name": "findOne", "db.collection.name": "session" }), "console", []);
    expect(span.category).toBe("db");
  });

  it("drops Next.js control-flow exceptions and the error status they caused", () => {
    const thrown = (type: string, message: string, attributes: Record<string, string | number> = {}) =>
      ({ ...readable({}), attributes, status: { code: 2, message }, events: [{ name: "exception", time: [1, 0], attributes: { "exception.type": type, "exception.message": message } }] }) as unknown as ReadableSpan;
    const span = toContractSpan(thrown("Error", "Internal: NoFallbackError"), "web", []);
    expect(span.events).toEqual([]);
    expect(span.status).toBe("unset");
    expect(toContractSpan(thrown("Error", "NEXT_HTTP_ERROR_FALLBACK;404"), "web", []).events).toEqual([]);
    expect(toContractSpan(thrown("APIError", "Unauthorized", { "http.response.status_code": 401 }), "web", []).events).toEqual([]);
    const real = toContractSpan(thrown("TypeError", "x is undefined"), "web", []);
    expect(real.events).toHaveLength(1);
    expect(real.status).toBe("error");
  });

  it("stores a span name with no query and no secret", () => {
    const named = (name: string) => toContractSpan({ ...readable({}), name } as unknown as ReadableSpan, "web", []).name;
    expect(named(`GET /m/${["eyJib2FyZElkIjoiYi0xIn0", "c2lnbmF0dXJlLW9mLXRoZS10aWNrZXQ"].join(".")}?access_token=x`)).toBe("GET /m/[redacted:signed-token]");
    expect(named("GET /orders/{id}")).toBe("GET /orders/{id}");
  });

  it("leaves a plain span internal", () => {
    expect(toContractSpan(readable({ "http.route": "/get-session" }), "console", []).category).toBe("internal");
  });
});

describe("StoreSpanProcessor", () => {
  it("keeps the app's version on spans that do not set one", () => {
    const added: Span[] = [];
    const store = { addSpan: (s: Span) => void added.push(s) } as unknown as TraceStore;
    new StoreSpanProcessor(store, "api", [], "2.0.0").onEnd(readable({}));
    new StoreSpanProcessor(store, "api", [], "2.0.0").onEnd(readable({ "service.version": "1.0.0" }));
    new StoreSpanProcessor(store, "api", []).onEnd(readable({}));
    expect(added.map((s) => s.attributes["service.version"])).toEqual(["2.0.0", "1.0.0", undefined]);
  });

  it("drops a framework's own telemetry call, and keeps the app's calls", () => {
    const added: Span[] = [];
    const store = { addSpan: (s: Span) => void added.push(s) } as unknown as TraceStore;
    const p = new StoreSpanProcessor(store, "web", []);
    p.onEnd({ ...readable({}), name: "fetch POST https://telemetry.nextjs.org/api/v1/record" } as unknown as ReadableSpan);
    p.onEnd(readable({ "url.full": "https://telemetry.nextjs.org/api/v1/record" }));
    p.onEnd(readable({ "url.full": "https://api.kanninja.test/boards" }));
    expect(added).toHaveLength(1);
  });

});
