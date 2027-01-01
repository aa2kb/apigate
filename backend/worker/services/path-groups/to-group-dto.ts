import type { PathGroupRow } from "../../../db/schema";
import type { RuleMethod } from "../../lib/path-groups";
import { toRuleMethod } from "./to-rule-method";

export type PathGroupDto = Omit<PathGroupRow, "teamId" | "method"> & { method: RuleMethod };

/** A saved group as the API returns it. */
export function toGroupDto({ teamId: _team, method, ...rest }: PathGroupRow): PathGroupDto {
  return { ...rest, method: toRuleMethod(method) };
}
