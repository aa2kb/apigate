import { generatedValue } from "./generated-value";
import type { HeaderRule, RuleContext, RuleResult } from "./model";

/** Applies header rules in order. Header names match case-insensitively. */
export function applyHeaderRules(
  headers: Headers,
  rules: readonly HeaderRule[],
  ctx: RuleContext,
): RuleResult[] {
  return rules.map((rule, index) => {
    try {
      if (rule.action === "remove") {
        headers.delete(rule.name);
      } else {
        headers.set(rule.name, generatedValue(rule.source, ctx) ?? rule.value);
      }
      return { index, status: "applied" as const };
    } catch (error) {
      // Headers refuse an invalid name or value with a TypeError.
      if (!(error instanceof TypeError)) throw error;
      return { index, status: "skipped" as const, reason: "The header could not be set" };
    }
  });
}
