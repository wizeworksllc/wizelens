// Smaller index blocks for the rollup and histogram tables. A block's size is fixed when a table is made, so an older table is swapped for a new one.
import { TIERS } from "@wizeworks/lens-core/internal";
import type { ChClient } from "./http.js";

/** Rows per index block. A page reads short runs of these tables (one kind, some hours), and the default 8192 made each run read far more. */
export const GRAIN = 1024;
export const GRAIN_SQL = `SETTINGS index_granularity = ${GRAIN}`;

export const GRAIN_TABLES: readonly string[] = TIERS.flatMap((t) => [`${t.table}_t`, `${t.hist}_t`]);
export const spareOf = (table: string) => `${table}_spare`;

const TRIES = 60;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The table's engine text while its blocks still have another size, or null. */
async function oldEngine(ch: ChClient, table: string): Promise<string | null> {
  const [row] = await ch.query<{ engine: string }>("SELECT engine_full AS engine FROM system.tables WHERE database = currentDatabase() AND name = {p1:String}", [table]);
  return row && !row.engine.includes(`index_granularity = ${GRAIN}`) ? row.engine : null;
}

const partitionsOf = (ch: ChClient, table: string) =>
  ch.query<{ id: string }>("SELECT DISTINCT partition_id AS id FROM system.parts WHERE database = currentDatabase() AND active AND rows > 0 AND table = {p1:String} ORDER BY id DESC", [table]);

/** Moves every row of the spare into the live table, newest first. A move is one step that loses and doubles nothing, so two servers may both try. */
async function drain(ch: ChClient, table: string): Promise<void> {
  for (let i = 0; i < TRIES; i++) {
    const left = await partitionsOf(ch, spareOf(table));
    if (!left.length) return;
    let failed: unknown;
    for (const { id } of left) await ch.command(`ALTER TABLE ${spareOf(table)} MOVE PARTITION ID '${id}' TO TABLE ${table}`).catch((err: unknown) => (failed = err));
    if (!failed) continue;
    if (i === TRIES - 1) throw failed;
    await pause(500);
  }
}

/** The same engine with small blocks. A project has one organization, so `org_id` may stay outside the sorting key, as it is in the older tables; newer servers want that said. */
export async function newEngine(ch: ChClient, engine: string): Promise<string> {
  const said = "allow_dimensions_outside_sorting_key";
  const [knows] = await ch.query<{ n: number }>("SELECT count() AS n FROM system.merge_tree_settings WHERE name = {p1:String}", [said]);
  const small = engine.replace(/index_granularity = \d+/, `index_granularity = ${GRAIN}`);
  return Number(knows?.n) && !engine.includes(said) ? `${small}, ${said} = 1` : small;
}

async function swap(ch: ChClient, table: string): Promise<boolean> {
  const spare = spareOf(table);
  const engine = await oldEngine(ch, table);
  const [has] = await ch.query<{ n: number }>("SELECT count() AS n FROM system.tables WHERE database = currentDatabase() AND name = {p1:String}", [spare]);
  if (!engine) {
    if (!Number(has?.n)) return false;
    await drain(ch, table);
    // ClickHouse itself refuses when rows came back, for example from another server's swap; the next start then moves them.
    await ch.command(`DROP TABLE IF EXISTS IF EMPTY ${spare}`).catch(() => undefined);
    return false;
  }
  await ch.command(`CREATE TABLE IF NOT EXISTS ${spare} AS ${table} ENGINE = ${await newEngine(ch, engine)}`);
  // Asked again just before: another server that starts now may have swapped it.
  const mine = (await oldEngine(ch, table)) !== null;
  if (mine) await ch.command(`EXCHANGE TABLES ${table} AND ${spare}`);
  await drain(ch, table);
  return mine;
}

/** Moved parts keep their old blocks until they merge; this merges them now, one table at a time. */
async function rewrite(ch: ChClient, tables: readonly string[]): Promise<void> {
  for (const t of tables) await ch.command(`OPTIMIZE TABLE ${t} FINAL`).catch(() => undefined);
}

/** Gives older tables the small blocks. New databases have them from the start, so this then only reads. Returns the merge that runs on after it. */
export async function shrinkBlocks(ch: ChClient): Promise<{ swapped: string[]; merged: Promise<void> }> {
  const swapped: string[] = [];
  for (const t of GRAIN_TABLES) {
    try {
      if (await swap(ch, t)) swapped.push(t);
    } catch (err) {
      // The old blocks are only slower, so a failed swap never keeps the server down; the next start tries again.
      console.error(`[wizelens-cloud] smaller blocks for ${t} failed; the next start tries again:`, err);
    }
  }
  return { swapped, merged: rewrite(ch, swapped) };
}
