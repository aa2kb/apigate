import { segmentsOf } from "./segments-of";

/** Decides whether one segment of a path fits. */
export type SegmentTest = (value: string) => boolean;

/** A whole-segment variable such as `{id}`. */
export const NAME_PART = /^\{[A-Za-z][A-Za-z0-9_]{0,31}\}$/;
/** A segment that only matches itself. */
export const LITERAL = /^[A-Za-z0-9_.~:@%-]{1,64}$/;

/** True when the path has one segment for each test and every segment fits. */
export function matchSegments(path: string, tests: SegmentTest[]): boolean {
  const values = segmentsOf(path);
  return values.length === tests.length && values.every((value, index) => tests[index]?.(value));
}
