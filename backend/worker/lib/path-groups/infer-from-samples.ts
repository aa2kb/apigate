import { patternFromSegments } from "./pattern-from-segments";
import type { SampleSegment } from "./pattern-from-segments";
import { segmentsOf } from "./segments-of";
import { validPath } from "./valid-path";

const MIN_SAMPLES = 3;
const MAX_SAMPLES = 5;

/** What sample paths have in common, or why they cannot be compared. */
export type Inferred =
  | { ok: true; segments: SampleSegment[]; pattern: string }
  | { ok: false; error: string };

/** 3–5 different example paths with the same shape → fixed and variable segments. */
export function inferFromSamples(samples: string[]): Inferred {
  const paths = [...new Set(samples.map((sample) => sample.trim()).filter(Boolean))];
  const tokens = paths.map((path) => segmentsOf(path));
  const [model = []] = tokens;
  if (
    paths.length < MIN_SAMPLES ||
    paths.length > MAX_SAMPLES ||
    !paths.every((path) => validPath(path)) ||
    tokens.some((parts) => parts.length !== model.length)
  ) {
    return { ok: false, error: "Use 3 to 5 different paths with the same number of segments." };
  }
  const segments = model.map((text, index) => ({
    text,
    variable: tokens.some((parts) => parts[index] !== text),
  }));
  if (!segments.some((segment) => segment.variable)) {
    return {
      ok: false,
      error: "The paths are identical. Use different values for the part that changes.",
    };
  }
  return { ok: true, segments, pattern: patternFromSegments(segments) };
}
