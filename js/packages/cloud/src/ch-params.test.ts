import { describe, expect, it } from "vitest";
import { chClient } from "./telemetry/ch/http.js";
import { CH_LIMIT, CH_URL } from "./test/ch.js";

/** Texts as SQL shapes have them: quotes, backslashes, line breaks, tabs, other alphabets, the key separator. */
const text = (i: number, length: number) => `SELECT 'it''s' \\ "a"\r\n\tFROM é日本\u001f${i} ${"= ?, ".repeat(length / 5)}`;

describe.skipIf(!CH_URL)("ClickHouse parameters", () => {
  // 2.4 MB in total: over the 1 MB that ClickHouse takes as an address.
  it.each([["short", 3, 100], ["long", 40, 60_000]])("arrive unchanged when they are %s", async (_name, count, length) => {
    const client = chClient({ url: `${CH_URL}/default` });
    const lists = Array.from({ length: count }, (_, i) => [text(i, length), "x"]);
    const columns = lists.map((_, i) => `{p${i + 1}:Array(String)} AS c${i}`).join(", ");
    const [row] = await client.query<Record<string, string[]>>(`SELECT ${columns}, {p${count + 1}:Float64} AS n, {p${count + 2}:Nullable(String)} AS none`, [...lists, 1.5, null]);
    expect(lists.every((list, i) => JSON.stringify(row![`c${i}`]) === JSON.stringify(list))).toBe(true);
    expect([row!.n, row!.none]).toEqual([1.5, null]);
  }, CH_LIMIT);
});
