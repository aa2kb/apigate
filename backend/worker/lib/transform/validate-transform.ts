import { MAX_RULES, MAX_TRANSFORM_BYTES } from "./model";
import type { Direction, DirectionRules, RuleIssue, Transform } from "./model";
import { validateBodyRules } from "./validate-body-rules";
import { validateHeaderRules } from "./validate-header-rules";

const LABELS: Record<Direction, string> = {
  request: "Request to origin",
  response: "Response to caller",
};

function countIssues(direction: Direction, { headers, body }: DirectionRules): RuleIssue[] {
  const label = LABELS[direction];
  const issues: RuleIssue[] = [];
  if (headers.length > MAX_RULES) {
    issues.push({
      where: `${direction}.headers`,
      message: `${label}: at most ${MAX_RULES} header rules`,
    });
  }
  if (body.length > MAX_RULES) {
    issues.push({
      where: `${direction}.body`,
      message: `${label}: at most ${MAX_RULES} body rules`,
    });
  }
  return issues;
}

/**
 * Checks a whole transform and returns every problem (empty when it is valid).
 * `protectedExtra` are header names that also may not be edited, such as the origin credential header.
 */
export function validateTransform(
  transform: Transform,
  protectedExtra: readonly string[] = [],
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  if (JSON.stringify(transform).length > MAX_TRANSFORM_BYTES) {
    issues.push({
      where: "transform",
      message: `Rules are too large (limit ${MAX_TRANSFORM_BYTES} bytes)`,
    });
  }
  for (const direction of ["request", "response"] as const) {
    const side = transform[direction];
    const label = LABELS[direction];
    issues.push(
      ...countIssues(direction, side),
      ...validateHeaderRules(side.headers, { direction, label, protectedExtra }),
      ...validateBodyRules(side.body, { direction, label }),
    );
  }
  return issues;
}
