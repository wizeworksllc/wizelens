import { annotateErrorFrames } from "@wizeworks/lens-core/internal";
import type { CloudApp } from "../app.js";
import { writeService } from "../repo/trace-write.js";
import type { Handler } from "./types.js";

/** The writer: browser error frames, the service registry (Postgres), then spans, logs, and metrics (telemetry store). */
export const writeMessage =
  (app: CloudApp): Handler =>
  async (m) => {
    // Browser errors group by their original frame: add it with the project's uploaded maps before they are stored.
    await annotateErrorFrames(m.write.spans, app.maps(m.projectId));
    await writeService(app.db, m.projectId, m.write, m.acceptedMs);
    await app.telemetry.write(m.projectId, m.write, app.config.now(), { batchId: m.batchId });
  };
