// The SQL executor: answers needs from the fact and rollup tables, with the memory executor's result shapes.
import { inWindow } from "../../stats/common.js";
import type { Trace } from "../../types.js";
import { emptyResults, type Executor, type Need, type NeedResults, type PageContext, type SeriesNeed, type TraceNeed, windowOfRef } from "../needs.js";
import { collate, msLit, num, type SqlSource, SqlText, scopeWhere } from "./dialect.js";
import { listSql } from "./list-sql.js";
import { groupsCh } from "./rollup-ch.js";
import { groupsSql, seriesSqlRows } from "./rollup-sql.js";
import { sameSeries, seriesCh } from "./series-ch.js";

export interface SqlExecutorOptions extends SqlSource {
  /** How long the 1 h tier keeps buckets: the organization's retention (cloud) or the hub's max age. */
  retentionMs: number;
  /** A whole stored trace by id (cloud `getTrace`, hub `getStoredTrace`). */
  loadTrace(traceId: string): Promise<Trace | null | undefined> | Trace | null | undefined;
}

/** By id when it started in one of the windows; else the newest trace in cur. */
async function traceSql(o: SqlExecutorOptions, need: TraceNeed, ctx: PageContext): Promise<Trace | null> {
  const windows = need.windows.map((r) => windowOfRef(ctx, r));
  if (need.traceId) {
    const q = new SqlText(o.d);
    const where = [...scopeWhere(q, o.scope), `trace_id = ${q.p(need.traceId)}`];
    const rows = await o.run.all(`SELECT start_ms FROM fact_traces WHERE ${where.join(" AND ")}`, q.params);
    if (rows.some((r) => windows.some((w) => inWindow(num(r.start_ms), w)))) {
      const t = await o.loadTrace(need.traceId);
      if (t) return t;
    }
  }
  const q = new SqlText(o.d);
  const where = [...scopeWhere(q, o.scope), `start_ms >= ${msLit(q.d, ctx.window.from)}`, `start_ms < ${msLit(q.d, ctx.window.to)}`];
  const [newest] = await o.run.all(`SELECT trace_id FROM fact_traces WHERE ${where.join(" AND ")} ORDER BY start_ms DESC, ${collate(o.d, "trace_id")} LIMIT 1`, q.params);
  return newest ? ((await o.loadTrace(String(newest.trace_id))) ?? null) : null;
}

/** Every series need. ClickHouse reads the same series over several windows at once. */
async function runSeries(o: SqlExecutorOptions, needs: readonly SeriesNeed[], ctx: PageContext, out: NeedResults): Promise<void> {
  const windowOf = (n: SeriesNeed) => windowOfRef(ctx, n.window);
  if (o.d.name !== "ch") {
    await Promise.all(needs.map(async (n) => void (out.series[n.id] = await seriesSqlRows(o, n, windowOf(n), ctx.now, o.retentionMs))));
    return;
  }
  const read = async (same: SeriesNeed[]) => {
    const rows = await seriesCh(o, same[0]!, same.map(windowOf), ctx.now, o.retentionMs);
    same.forEach((n, i) => (out.series[n.id] = rows[i]!));
  };
  await Promise.all(sameSeries(needs).map(read));
}

/** An executor over a host's stats tables. Needs run in parallel; a pool spreads them, one connection queues them. */
export function sqlExecutor(o: SqlExecutorOptions): Executor {
  const groups = o.d.name === "ch" ? groupsCh : groupsSql;
  return {
    async run(needs, ctx): Promise<NeedResults> {
      const out = emptyResults();
      const one = async (need: Exclude<Need, SeriesNeed>) => {
        if (need.type === "trace") return void (out.traces[need.id] = await traceSql(o, need, ctx));
        const w = windowOfRef(ctx, need.window);
        if (need.type === "groups") out.groups[need.id] = await groups(o, need, w, ctx.now, o.retentionMs);
        else out.lists[need.id] = await listSql(o, need, w);
      };
      const series = needs.filter((n) => n.type === "series");
      await Promise.all([...needs.filter((n) => n.type !== "series").map(one), runSeries(o, series, ctx, out)]);
      return out;
    },
  };
}
