import { lt, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { transaction, createDb } from "../../db/client";
import { identityHints, identityRules, profileFields, userRequests } from "../../db/schema";
import { DAY } from "../lib/time";
import { logFailure } from "../log-failure";
import type { Bindings } from "../types";
import { reviewIdentity } from "./identity-review/review-identity";

const REVIEW_HOUR = 3;

/** Older than the days a team keeps its users. */
function isExpired(table: SQL, time: number): SQL {
  return sql`at < ${time}::bigint-${DAY}::bigint*coalesce((select days from identity_settings where team_id=${table}.team_id),7)`;
}

/** Removes expired user data and, once a day, reviews how the users of each team are recognised. */
export async function identityMaintenance(env: Bindings, time = Date.now()): Promise<void> {
  const db = createDb(env);
  await transaction(db, (tx) => [
    tx.delete(identityHints).where(lt(identityHints.seen, time - DAY)),
    tx.delete(userRequests).where(isExpired(sql`user_requests`, time)),
    tx.delete(profileFields).where(isExpired(sql`profile_fields`, time)),
  ]);
  if (new Date(time).getUTCHours() !== REVIEW_HOUR) return;
  const teams = await db.selectDistinct({ id: identityRules.teamId }).from(identityRules);
  for (const { id: teamId } of teams) {
    await reviewIdentity(db, time, { teamId, key: env.OPENAI_API_KEY }).catch(
      logFailure({ operation: "identity.review", fallback: undefined, traceId: teamId }),
    );
  }
}
