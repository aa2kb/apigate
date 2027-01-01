import type { Compiled } from "./compiled";
import { MAX_SEGMENTS } from "./model";
import { LITERAL, matchSegments, NAME_PART } from "./segment-test";
import type { SegmentTest } from "./segment-test";
import { segmentsOf } from "./segments-of";
import { validPath } from "./valid-path";

/** How much of a refused segment the error shows. */
const SHOWN_CHARACTERS = 20;

/** Compiles a path pattern such as `/task/{id}/dessert`, where `{name}` and `*` stand for a whole segment. */
export function compilePattern(pattern: string): Compiled {
  if (!validPath(pattern) || pattern === "/") {
    return { ok: false, error: "Start with / and enter a valid path pattern." };
  }
  const parts = segmentsOf(pattern);
  if (parts.length > MAX_SEGMENTS) {
    return { ok: false, error: `Use at most ${MAX_SEGMENTS} segments.` };
  }
  const tests: SegmentTest[] = [];
  let variables = 0;
  for (const part of parts) {
    if (part === "*" || NAME_PART.test(part)) {
      variables += 1;
      tests.push(() => true);
    } else if (/[{}*]/.test(part)) {
      return { ok: false, error: "Use a whole segment such as {id} or *." };
    } else if (LITERAL.test(part)) {
      tests.push((value) => value === part);
    } else {
      const shown = part.slice(0, SHOWN_CHARACTERS);
      return { ok: false, error: `“${shown}” has characters a path pattern cannot use.` };
    }
  }
  if (!variables) return { ok: false, error: "Add at least one {name} or * segment." };
  return { ok: true, label: pattern, test: (path) => matchSegments(path, tests) };
}
