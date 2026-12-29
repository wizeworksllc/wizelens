import type { ModelParams } from "../models/input.js";
import type { PageData } from "./needs.js";

/** A page whose filters, sort, and paging only pick from what it found: `base` is the slow part, `view` one look at it. */
export interface ListDef<M, B = unknown> {
  /** Parameters `base` does not use. */
  params: readonly string[];
  base(d: PageData): B;
  view(base: B, params: ModelParams): M;
}
