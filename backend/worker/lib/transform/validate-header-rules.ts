import { MAX_HEADER_VALUE } from "./model";
import type { Direction, HeaderRule, RuleIssue } from "./model";
import { isProtectedHeader } from "./protected-header";

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
const MAX_NAME_LENGTH = 128;

function valueProblems({ name, value }: HeaderRule): string[] {
  const problems: string[] = [];
  if (value.length === 0) problems.push(`${name} needs a value`);
  if (value.length > MAX_HEADER_VALUE) problems.push(`${name} value is too long`);
  if (/[\r\n\0]/.test(value)) problems.push(`${name} value may not contain line breaks`);
  return problems;
}

/** The side of the call whose rules are checked, and the extra headers they may not touch. */
export type HeaderScope = {
  direction: Direction;
  label: string;
  protectedExtra: readonly string[];
};

/** Every problem of one direction's header rules, in rule order. */
export function validateHeaderRules(
  rules: readonly HeaderRule[],
  { direction, label, protectedExtra }: HeaderScope,
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const seen = new Set<string>();
  for (const [index, rule] of rules.entries()) {
    const where = `${direction}.headers[${index}]`;
    const report = (problem: string): void => {
      issues.push({ where, message: `${label}: ${problem}` });
    };
    if (!HEADER_NAME.test(rule.name) || rule.name.length > MAX_NAME_LENGTH) {
      report(`"${rule.name}" is not a valid header name`);
      continue;
    }
    if (isProtectedHeader(rule.name, direction, protectedExtra)) {
      report(`${rule.name} is a protected gateway, authentication or transport header`);
    }
    const key = rule.name.toLowerCase();
    if (seen.has(key)) report(`more than one rule for ${rule.name}`);
    seen.add(key);
    if (rule.action === "set" && rule.source === "custom") {
      for (const problem of valueProblems(rule)) report(problem);
    }
  }
  return issues;
}
