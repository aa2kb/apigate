import { compileRule } from "./compile-rule";
import { isRouteWord } from "./is-route-word";
import { NAME_PART } from "./segment-test";
import { segmentsOf } from "./segments-of";

/** A stricter rule that keeps words such as `search` out of an ID position. */
export type NumericHint = { kind: "regex"; pattern: string };

/** Longest number the suggested class can ask for. */
const MAX_DIGITS = 99;

/** The bounded number class for the values of one position, or null when a class would not separate them from words. */
function numberClass(values: string[]): string | null {
  const words = values.filter((value) => isRouteWord(value));
  const rest = values.filter((value) => !isRouteWord(value));
  if (words.length === 0 || rest.length === 0) return null;
  if (!rest.every((value) => /^\d{1,99}$/.test(value))) return null;
  const longest = Math.max(...rest.map((value) => value.length));
  return `[0-9]{1,${Math.min(MAX_DIGITS, Math.max(longest, 1))}}`;
}

/** Suggests `[0-9]{1,N}` for variable positions when the matched values mix numbers with words. */
export function numericHint(pattern: string, matchedPaths: string[]): NumericHint | null {
  const parts = segmentsOf(pattern);
  const suggested: string[] = [];
  let hinted = false;
  for (const [position, part] of parts.entries()) {
    if (part !== "*" && !NAME_PART.test(part)) {
      suggested.push(part);
      continue;
    }
    const values = new Set(matchedPaths.map((path) => segmentsOf(path)[position] ?? ""));
    const digits = numberClass([...values]);
    if (digits === null) return null;
    suggested.push(digits);
    hinted = true;
  }
  if (!hinted) return null;
  const regex = `^/${suggested.join("/")}$`;
  return compileRule({ kind: "regex", pattern: regex }).ok
    ? { kind: "regex", pattern: regex }
    : null;
}
