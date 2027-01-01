import { and, asc, eq, gte, sql } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { identityHints, identityRules, integrations } from "../../../db/schema";
import { DAY } from "../../lib/time";
import { describeField } from "../identity-rule/describe-field";
import { candidates } from "../identity/candidates";
import type { Candidate } from "../identity/candidates";

const ENDPOINTS_A_DAY = 8;

export type RuleRow = typeof identityRules.$inferSelect;

/** A place where discovery saw a field, with how often. */
export type ObservedField = Candidate & { count: number };

/** An endpoint to review: its rule and the fields seen there in the last day. */
export type ReviewItem = { row: RuleRow; safe: ObservedField[] };

async function readObserved(db: Db, row: RuleRow, time: number): Promise<ObservedField[]> {
  const observed = await db
    .select()
    .from(identityHints)
    .where(
      and(
        eq(identityHints.endpointId, row.endpointId),
        eq(identityHints.revision, row.revision),
        gte(identityHints.seen, time - DAY),
      ),
    );
  return candidates.flatMap((candidate) => {
    const hit = observed.find(({ path }) => path === describeField(candidate.mapping));
    return hit ? [{ ...candidate, count: hit.count }] : [];
  });
}

/** The endpoints of a team with automatic discovery that were reviewed longest ago, eight a day. */
export async function listObservedFields(
  db: Db,
  teamId: string,
  time: number,
): Promise<ReviewItem[]> {
  const endpoints = await db
    .select({ row: identityRules })
    .from(identityRules)
    .innerJoin(integrations, eq(integrations.id, identityRules.endpointId))
    .where(
      and(
        eq(identityRules.teamId, teamId),
        eq(integrations.logRequests, true),
        sql`(config->>'automatic')::boolean AND (config->>'jwt' IS NOT NULL OR config->>'server' IS NOT NULL)`,
      ),
    )
    .orderBy(asc(identityRules.reviewed), asc(identityRules.endpointId))
    .limit(ENDPOINTS_A_DAY);
  return Promise.all(
    endpoints.map(async ({ row }) => ({ row, safe: await readObserved(db, row, time) })),
  );
}
