import type { RuleMethod } from "../../lib/path-groups";
import { ANY, METHOD_CHOICES } from "../../lib/path-groups/model";

/** The method of a rule; any other text counts as every method. */
export function toRuleMethod(text: string): RuleMethod {
  return METHOD_CHOICES.find((method) => method === text) ?? ANY;
}
