import type { PathGroupRow } from "../../../db/schema";
import type { GroupRule } from "../../lib/path-groups";
import { toRuleMethod } from "./to-rule-method";

/** The rule of a saved group, for matching paths. */
export function toRule({ id, name, method, kind, pattern, appliesFrom }: PathGroupRow): GroupRule {
  return { id, name, method: toRuleMethod(method), kind, pattern, appliesFrom };
}
