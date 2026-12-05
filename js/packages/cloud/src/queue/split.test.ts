import { describe, expect, it } from "vitest";
import { splitMessage } from "./split.js";
import type { IngestMessage } from "./types.js";

const msg = (spans: number, batchId: string | null = "k"): IngestMessage => ({
  projectId: "p",
  orgId: "o",
  batchId,
  acceptedMs: 0,
  write: { sender: { service: "api" }, via: "addon", spans: Array.from({ length: spans }, (_, i) => ({ spanId: String(i) }) as never), logs: [], remotes: [], metrics: [] },
});

describe("splitMessage", () => {
  it("halves every list, and gives each half its own batch id", () => {
    const [a, b] = splitMessage(msg(3))!;
    expect([a.write.spans.length, b.write.spans.length]).toEqual([2, 1]);
    expect([a.batchId, b.batchId]).toEqual(["k:a", "k:b"]);
    expect(splitMessage(msg(2, null))![0].batchId).toBeNull();
  });

  it("cannot split one item", () => {
    expect(splitMessage(msg(1))).toBeNull();
  });
});
