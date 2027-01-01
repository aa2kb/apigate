import { createDb } from "../../db/client";
import { integrations } from "../../db/schema";
import type { Bindings } from "../types";
import { writeLog } from "../write-log";
import { reviewTeam } from "./discovery-review/review-team";

const REVIEW_HOUR = 2;
const TEAMS_AT_ONCE = 4;

/** Reviews every team with endpoints, in the one hour of the day it is due (02:00 UTC). */
export async function dailyReview(env: Bindings, now = Date.now()): Promise<void> {
  if (!env.CF_ANALYTICS_TOKEN || new Date(now).getUTCHours() !== REVIEW_HOUR) return;
  const db = createDb(env);
  const teams = await db.selectDistinct({ id: integrations.teamId }).from(integrations);
  for (let index = 0; index < teams.length; index += TEAMS_AT_ONCE) {
    const results = await Promise.allSettled(
      teams
        .slice(index, index + TEAMS_AT_ONCE)
        .map(async (team) => reviewTeam({ db, env }, team.id, { now })),
    );
    for (const result of results) {
      if (result.status === "rejected") {
        writeLog({ level: "warn", operation: "discovery.review.incomplete", error: result.reason });
      }
    }
  }
}
