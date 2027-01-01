import type { BodyRule } from "../lib/transform/model";

export const ruleContext = { requestId: "req123", now: () => new Date("2026-12-15T10:30:00.000Z") };

/** A test rule with a default custom JSON null value. */
export const bodyRule = (
  rule: Partial<BodyRule> & Pick<BodyRule, "action" | "path">,
): BodyRule => ({
  source: "custom",
  value: "null",
  ...rule,
});
