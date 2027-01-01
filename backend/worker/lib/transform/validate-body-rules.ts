import { MAX_BODY_VALUE } from "./model";
import type { BodyRule, Direction, RuleIssue } from "./model";
import { parseCustomJson } from "./parse-custom-json";
import { parsePath } from "./parse-path";

function valueProblem({ path, value }: BodyRule): string | null {
  if (value.length > MAX_BODY_VALUE) return `value for ${path} is too long`;
  if (parseCustomJson(value).ok) return null;
  return `value for ${path} is not valid JSON (text needs quotes, for example "hello")`;
}

/** Every problem of one direction's JSON rules, in rule order. */
export function validateBodyRules(
  rules: readonly BodyRule[],
  { direction, label }: { direction: Direction; label: string },
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  for (const [index, rule] of rules.entries()) {
    const where = `${direction}.body[${index}]`;
    if (!parsePath(rule.path)) {
      issues.push({
        where,
        message: `${label}: "${rule.path}" is not a valid JSON path (use keys and array positions joined by dots)`,
      });
    }
    const problem = rule.source === "custom" ? valueProblem(rule) : null;
    if (problem) issues.push({ where, message: `${label}: ${problem}` });
  }
  return issues;
}
