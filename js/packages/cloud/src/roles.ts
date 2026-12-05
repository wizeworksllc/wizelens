// The cloud as one process ("all"), or split: web pods answer calls and queue ingest; one worker pod writes, settles, and runs jobs.
export type Role = "all" | "web" | "worker";

/** Answers the API, the dashboard, and ingest. */
export const servesWeb = (role: Role): boolean => role !== "worker";
/** Writes queued batches, settles traces, and runs the background jobs. */
export const doesWork = (role: Role): boolean => role !== "web";

export function roleOf(raw: string | undefined): Role | undefined {
  if (raw === undefined || raw === "") return undefined;
  if (raw === "all" || raw === "web" || raw === "worker") return raw;
  throw new Error(`--role: "${raw}" is not all, web, or worker.`);
}

/** Split pods share their state through Postgres and NATS, never through memory or a local file. */
export function checkRole(o: { role?: Role; queue?: string; database?: string }): void {
  if (!o.role || o.role === "all") return;
  if (!o.queue?.startsWith("nats://")) throw new Error(`--role ${o.role} needs --queue nats://...: web and worker pods share the queue.`);
  if (!/^postgres(ql)?:\/\//.test(o.database ?? "")) throw new Error(`--role ${o.role} needs a postgres:// database: web and worker pods share it.`);
}
