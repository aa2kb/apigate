import type { Transform } from "./model";

/** A new transform without rules. */
export function emptyTransform(): Transform {
  return { request: { headers: [], body: [] }, response: { headers: [], body: [] } };
}
