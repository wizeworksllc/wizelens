import { afterAll, describe, expect, it } from "vitest";
import { GRAIN, GRAIN_TABLES, newEngine, shrinkBlocks, spareOf } from "./telemetry/ch/grain.js";
import { type ChClient, chClient } from "./telemetry/ch/http.js";
import { CH_LIMIT, CH_URL, type ChTest, chTest } from "./test/ch.js";

const opened: ChTest[] = [];
afterAll(async () => {
  for (const t of opened) await t.store.close();
  await Promise.all(opened.map((t) => t.drop()));
});

const T = "rollup_1h_t";
const add = (ch: ChClient, n: number) =>
  ch.command(`INSERT INTO ${T} (project_id, org_id, env, kind, key, bucket_ms, n) SELECT 'p', 'o', 'prod', 'k', toString(number % 5000), 1.7e12 + (number % 2) * 2.7e9, 1 FROM numbers(${n})`);
const total = async (ch: ChClient, table = T) => Number((await ch.query<{ n: number }>(`SELECT sum(n) AS n FROM ${table}`))[0]!.n);
const engineOf = async (ch: ChClient) => (await ch.query<{ e: string }>("SELECT engine_full AS e FROM system.tables WHERE database = currentDatabase() AND name = {p1:String}", [T]))[0]!.e;
const has = async (ch: ChClient, name: string) => (await ch.query("SELECT 1 FROM system.tables WHERE database = currentDatabase() AND name = {p1:String}", [name])).length > 0;

/** A database whose table still has the old blocks, as every one made before had. */
async function older(): Promise<ChClient> {
  const t = await chTest();
  opened.push(t);
  const ch = chClient({ url: t.url });
  const engine = (await newEngine(ch, await engineOf(ch))).replace(`index_granularity = ${GRAIN}`, "index_granularity = 8192");
  await ch.command(`CREATE TABLE old_t AS ${T} ENGINE = ${engine}`);
  await ch.command(`EXCHANGE TABLES old_t AND ${T}`);
  await ch.command("DROP TABLE old_t");
  await add(ch, 20_000);
  return ch;
}

describe.skipIf(!CH_URL)("Small index blocks for older tables", () => {
  it("makes new databases with them, and then has nothing to do", async () => {
    const t = await chTest();
    opened.push(t);
    const ch = chClient({ url: t.url });
    expect(await engineOf(ch)).toContain(`index_granularity = ${GRAIN}`);
    expect((await shrinkBlocks(ch)).swapped).toEqual([]);
    for (const table of GRAIN_TABLES) expect(await has(ch, spareOf(table))).toBe(false);
  }, CH_LIMIT);

  it("keeps every row, those written during the swap too, and rewrites the old blocks", async () => {
    const ch = await older();
    const writes = (async () => { for (let i = 0; i < 20; i++) await add(ch, 1_000); })();
    const { swapped, merged } = await shrinkBlocks(ch);
    await Promise.all([writes, merged]);
    expect(swapped).toEqual([T]);
    expect(await engineOf(ch)).toContain(`index_granularity = ${GRAIN}`);
    expect(await total(ch)).toBe(40_000);
    expect(await total(ch, spareOf(T))).toBe(0);
    await ch.command(`OPTIMIZE TABLE ${T} FINAL`);
    const [parts] = await ch.query<{ marks: number; rows: number }>("SELECT sum(marks) AS marks, sum(rows) AS rows FROM system.parts WHERE database = currentDatabase() AND active AND table = {p1:String}", [T]);
    expect(Number(parts!.marks)).toBeGreaterThan(Number(parts!.rows) / GRAIN);
    await shrinkBlocks(ch);
    expect(await has(ch, spareOf(T))).toBe(false);
  }, CH_LIMIT);

  it("loses and doubles nothing when several servers start at once, or one stopped half way", async () => {
    const ch = await older();
    await Promise.all([1, 2, 3].map(async () => (await shrinkBlocks(ch)).merged));
    expect(await total(ch)).toBe(20_000);
    const half = await older();
    await half.command(`CREATE TABLE ${spareOf(T)} AS ${T} ENGINE = ${await newEngine(half, await engineOf(half))}`);
    await half.command(`EXCHANGE TABLES ${T} AND ${spareOf(T)}`);
    expect(await total(half)).toBe(0);
    await shrinkBlocks(half);
    expect(await total(half)).toBe(20_000);
  }, CH_LIMIT);
});
