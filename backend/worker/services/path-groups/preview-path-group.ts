import type { Db } from "../../../db/client";
import { learnPositions, previewRule } from "../../lib/path-groups";
import type { Preview, RuleDef } from "../../lib/path-groups";
import type { AnalyticsEnv } from "../analytics";
import type { AnalyticsRange } from "../analytics-sql";
import { listPathGroups } from "../path-groups";
import { getRecentPaths } from "./get-recent-paths";
import { toRule } from "./to-rule";

export type GroupPreview = Preview & { available: boolean; days: number; truncated: boolean };

function rangeForDays(days: number): AnalyticsRange {
  if (days <= 1) return "24h";
  return days <= 7 ? "7d" : "30d";
}

/** What a rule would group in recent traffic, from the raw paths seen in the retained window. */
export async function previewPathGroup(
  { db, env }: { db: Db; env: AnalyticsEnv },
  teamId: string,
  { rule, days }: { rule: RuleDef; days: number },
): Promise<GroupPreview> {
  const [{ available, truncated, paths }, existing] = await Promise.all([
    getRecentPaths(env, teamId, rangeForDays(days)),
    listPathGroups(db, teamId),
  ]);
  const learned = learnPositions(paths.map((row) => row.path));
  const rules = existing.map((row) => toRule(row));
  return { ...previewRule(rule, paths, { existing: rules, learned }), available, days, truncated };
}
