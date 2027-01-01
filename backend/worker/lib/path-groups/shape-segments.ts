import { segmentsOf } from "./segments-of";
import { shapeOf } from "./shape-of";

/** One segment of a path: as it was sent, and with an ID or date replaced by its variable. */
export type ShapedSegment = { raw: string; shaped: string; isShape: boolean };

/** Splits a path and replaces every ID and date in it by a variable. */
export function shapeSegments(path: string): ShapedSegment[] {
  return segmentsOf(path).map((raw) => {
    const shape = shapeOf(raw);
    return { raw, shaped: shape ? `{${shape}}` : raw, isShape: shape !== null };
  });
}
