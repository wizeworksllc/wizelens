import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const asked: string[] = [];
let capabilities: string[] = [];

beforeEach(() => {
  asked.length = 0;
  vi.resetModules();
  vi.stubGlobal("window", { location: { href: "http://lens.test/_wizelens/" }, addEventListener: () => {}, dispatchEvent: () => true });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  // Hidden, so the store polls once and sets no timer.
  vi.stubGlobal("document", { hidden: true, addEventListener: () => {} });
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(new URL(url).pathname.replace("/_wizelens/", ""));
    const body = url.includes("api/info") ? { capabilities } : url.includes("api/services") ? { services: [], environments: [], projects: [], traces: 0, spans: 0 } : [];
    return new Response(JSON.stringify(body));
  });
});

afterEach(() => vi.unstubAllGlobals());

async function poll(): Promise<{ status?: string; asked: string[] }> {
  const { DataStore } = await import("./store");
  const store = new DataStore();
  await new Promise<void>((done) => (store.subscribe(done), store.start()));
  return { status: store.getSnapshot().sources[0]?.status, asked };
}

describe("what the dashboard loads in the background", () => {
  it("asks a host that computes the numbers for its services, never for traces", async () => {
    capabilities = ["registry", "serverStats"];
    expect(await poll()).toEqual({ status: "ok", asked: ["api/info", "api/services"] });
  });

  it("loads the traces of an in-app host, as the numbers are worked out here", async () => {
    capabilities = [];
    expect(await poll()).toEqual({ status: "ok", asked: ["api/info", "api/traces"] });
  });
});
