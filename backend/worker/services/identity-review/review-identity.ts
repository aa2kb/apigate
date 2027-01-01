import { and, eq, lt } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { identityRules, identitySettings } from "../../../db/schema";
import { DAY } from "../../lib/time";
import { recordAudit } from "../audit";
import { addToHistory } from "../identity-rule/add-to-history";
import { endpointRule } from "../identity-rule/endpoint-rule";
import { askForVotes } from "./ask-for-votes";
import type { Reviewer } from "./ask-for-votes";
import { chooseFields } from "./choose-fields";
import { listObservedFields } from "./observed-fields";
import type { RuleRow } from "./observed-fields";

/** Claims today's review of a team; false when another run already did it. */
async function claimToday(db: Db, teamId: string, time: number): Promise<boolean> {
  const today = Math.floor(time / DAY) * DAY;
  const claimed = await db
    .insert(identitySettings)
    .values({ teamId, reviewed: time })
    .onConflictDoUpdate({
      target: identitySettings.teamId,
      set: { reviewed: time },
      setWhere: lt(identitySettings.reviewed, today),
    })
    .returning();
  return claimed.length > 0;
}

type Outcome = ReturnType<typeof chooseFields> & { status: string; time: number };

/** Saves the outcome, unless someone changed the rule during the review. */
async function saveReview(
  db: Db,
  row: RuleRow,
  { fields, changes, status, time }: Outcome,
): Promise<void> {
  const changed = changes.length > 0;
  const entry = { by: "Discovery", at: time, details: changes.join(", ") };
  const updated = await db
    .update(identityRules)
    .set({
      config: { ...row.config, fields },
      reviewed: time,
      status,
      history: changed ? addToHistory(entry, row.history) : row.history,
      revision: row.revision + Number(changed),
    })
    .where(and(endpointRule(row), eq(identityRules.revision, row.revision)))
    .returning();
  if (!changed || updated.length === 0) return;
  await recordAudit(db, {
    teamId: row.teamId,
    integrationId: row.endpointId,
    actorUserId: null,
    action: "identity.discovered",
    metadata: { changes: changes.length },
  });
}

/** Once a day, lets automatic discovery settle how the users of a team are recognised. */
export async function reviewIdentity(db: Db, time: number, reviewer: Reviewer): Promise<void> {
  const { teamId } = reviewer;
  if (!(await claimToday(db, teamId, time))) return;
  const batch = await listObservedFields(db, teamId, time);
  const votes = await askForVotes(batch, reviewer);
  for (const [index, item] of batch.entries()) {
    const choice = chooseFields(item, votes.approved[index] ?? []);
    const status = item.safe.length > 0 ? votes.status : "No observations";
    await saveReview(db, item.row, { ...choice, status, time });
  }
}
