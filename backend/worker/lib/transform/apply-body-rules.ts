import { parseJson } from "../parse-json";
import { applyBodyRule } from "./apply-body-rule";
import { JSON_BODY_LIMIT } from "./model";
import type { BodyRule, RuleContext, RuleResult } from "./model";

export type BodyOutcome = {
  /** The new body text, or null when the body was left as it was. */
  text: string | null;
  results: RuleResult[];
  /** Why every rule was skipped when the body was not JSON, or too big. */
  note?: string;
};

/** Applies JSON rules, in order, to a body given as text. Non-JSON or oversized bodies pass through. */
export function applyBodyRules(
  text: string,
  rules: readonly BodyRule[],
  ctx: RuleContext,
): BodyOutcome {
  if (rules.length === 0) return { text: null, results: [] };
  const skipAll = (reason: string): BodyOutcome => ({
    text: null,
    results: rules.map((_, index) => ({ index, status: "skipped" as const, reason })),
    note: reason,
  });
  if (text.length > JSON_BODY_LIMIT) {
    return skipAll("The body is larger than 1 MiB, so it passes through unchanged");
  }
  const root = parseJson(text);
  if (root === undefined) return skipAll("The body is not JSON, so it passes through unchanged");
  if (root === null || typeof root !== "object") {
    return skipAll("The body is not a JSON object or array, so it passes through unchanged");
  }
  const results = rules.map((rule, index): RuleResult => {
    const outcome = applyBodyRule(root, rule, ctx);
    return outcome.ok
      ? { index, status: "applied" }
      : { index, status: "skipped", reason: outcome.reason };
  });
  const changed = results.some(({ status }) => status === "applied");
  return { text: changed ? JSON.stringify(root) : null, results };
}
