// Batches already added to the metric rollups. Rollup sums ADD, so a resent batch with the same id must add nothing. Kept two days.
import type { ChClient } from "./http.js";
import { secondsOf } from "./schema-raw.js";

/** One row per batch id and lane (environment and service): a batch splits into lanes, and each lane counts it once. */
export const SEEN_DDL = `CREATE TABLE IF NOT EXISTS ingest_seen (
    project_id LowCardinality(String), batch_id String, lane String, seen_ms Float64
  ) ENGINE = ReplacingMergeTree ORDER BY (project_id, batch_id, lane) TTL ${secondsOf("seen_ms")} + INTERVAL 2 DAY DELETE`;

/** True when this lane already counted the batch. */
export async function seenBefore(ch: ChClient, projectId: string, batchId: string, lane: string): Promise<boolean> {
  const sql = "SELECT 1 AS hit FROM ingest_seen WHERE project_id = {p1:String} AND batch_id = {p2:String} AND lane = {p3:String} LIMIT 1";
  return (await ch.query(sql, [projectId, batchId, lane])).length > 0;
}

/** Note that this lane counted the batch. A plain insert, so the lane's next write already sees it. */
export const markSeen = (ch: ChClient, projectId: string, batchId: string, lane: string, now: number): Promise<void> =>
  ch.insert("ingest_seen", [{ project_id: projectId, batch_id: batchId, lane, seen_ms: now }]);
