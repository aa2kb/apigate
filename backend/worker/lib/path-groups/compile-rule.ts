import { compilePattern } from "./compile-pattern";
import { compileRegex } from "./compile-regex";
import type { Compiled } from "./compiled";
import { MAX_PATTERN_LENGTH } from "./model";
import type { RuleDef } from "./model";

/** Validates a rule and returns a matcher. Only bounded, linear-time shapes are accepted, so a rule can never be slow. */
export function compileRule(def: Pick<RuleDef, "kind" | "pattern">): Compiled {
  const pattern = def.pattern.trim();
  if (!pattern) return { ok: false, error: "Enter a path pattern." };
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return { ok: false, error: `Use at most ${MAX_PATTERN_LENGTH} characters.` };
  }
  return def.kind === "regex" ? compileRegex(pattern) : compilePattern(pattern);
}
