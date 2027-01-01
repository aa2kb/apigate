import type { Compiled } from "./compiled";
import { MAX_SEGMENTS } from "./model";
import { LITERAL, matchSegments } from "./segment-test";
import type { SegmentTest } from "./segment-test";
import { segmentsOf } from "./segments-of";

const BOUNDED_CLASS = /^\[(?:0-9|a-z|A-Z|_|\\-)+\]\{([1-9]\d?)(?:,([1-9]\d?))?\}$/;

function regexSegmentTest(part: string): SegmentTest | null {
  if (LITERAL.test(part)) return (value) => value === part;
  const bounds = BOUNDED_CLASS.exec(part);
  if (!bounds || (bounds[2] && Number(bounds[2]) < Number(bounds[1]))) return null;
  const expression = new RegExp(`^${part}$`);
  return (value) => expression.test(value);
}

/** Compiles an anchored regex whose segments are fixed text or one bounded character class. */
export function compileRegex(pattern: string): Compiled {
  if (!pattern.startsWith("^/") || !pattern.endsWith("$")) {
    return { ok: false, error: "Anchor the regex with ^/ and $. Use a simple, bounded pattern." };
  }
  const parts = segmentsOf(pattern.slice(1, -1));
  if (parts.length === 0 || parts.length > MAX_SEGMENTS) {
    return { ok: false, error: `Use between 1 and ${MAX_SEGMENTS} segments.` };
  }
  const tests: SegmentTest[] = [];
  for (const part of parts) {
    const test = regexSegmentTest(part);
    if (!test) {
      return {
        ok: false,
        error: "This pattern is too complex. Use a bounded class such as [0-9]{1,8} per segment.",
      };
    }
    tests.push(test);
  }
  return { ok: true, label: pattern, test: (path) => matchSegments(path, tests) };
}
