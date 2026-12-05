import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chClient, traceClickHouse } from "./telemetry/ch/http.js";

let server: Server | undefined;
afterEach(async () => {
  traceClickHouse(null);
  await new Promise((r) => (server ? server.close(r) : r(null)));
  server = undefined;
});

/** A stand-in for ClickHouse's HTTP interface: one JSON row for every call. */
async function fakeClickHouse(): Promise<string> {
  server = createServer((req, res) => {
    req.resume();
    req.on("end", () => res.writeHead(200).end('{"n":1}\n'));
  });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return `http://default@127.0.0.1:${(server.address() as AddressInfo).port}/wizelens`;
}

describe("ClickHouse calls as query spans", () => {
  it("passes every query, command, and insert through the tracer with its SQL, and stops when cleared", async () => {
    const ch = chClient({ url: await fakeClickHouse() });
    const seen: { sql: string; params: readonly unknown[] }[] = [];
    traceClickHouse((sql, params, fn) => (seen.push({ sql, params }), fn()));
    expect(await ch.query<{ n: number }>("SELECT {p1:UInt8} AS n", [1])).toEqual([{ n: 1 }]);
    await ch.command("OPTIMIZE TABLE spans_raw");
    await ch.insert("spans_raw", [{ a: 1 }]);
    expect(seen).toEqual([
      { sql: "SELECT {p1:UInt8} AS n", params: [1] },
      { sql: "OPTIMIZE TABLE spans_raw", params: [] },
      { sql: "INSERT INTO spans_raw FORMAT JSONEachRow", params: [] },
    ]);
    traceClickHouse(null);
    await ch.query("SELECT 1");
    expect(seen).toHaveLength(3);
  });

  it("passes a failed call's error through the tracer unchanged", async () => {
    const ch = chClient({ url: "http://default@127.0.0.1:1/wizelens", timeoutMs: 500 });
    const errors: unknown[] = [];
    traceClickHouse((_sql, _params, fn) => fn().catch((err: unknown) => (errors.push(err), Promise.reject(err))));
    await expect(ch.command("SELECT 1")).rejects.toThrow();
    expect(errors).toHaveLength(1);
  });
});
