import { and, eq, gt } from "drizzle-orm";

import type { Db } from "../../db/client";
import { auditEvents, teamMembers } from "../../db/schema";
import type { User } from "../../db/schema";
import { HOUR, now } from "../lib/time";
import { recordAudit } from "./audit";

const ACTION = "member.sign_in_refused";

/**
 * Notes that another Clerk user tried this account's email: one activity event per team of the account, at
 * most once an hour (the refused app keeps calling). Neither the event nor the log line holds an email.
 */
export async function recordSignInRefused(db: Db, user: User): Promise<void> {
  console.warn(`Sign-in refused: the email of ${user.id} is linked to another Clerk user`);
  const memberships = await db.query.teamMembers.findMany({
    where: eq(teamMembers.userId, user.id),
  });
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  for (const { teamId } of memberships) {
    const recent = await db.query.auditEvents.findFirst({
      where: and(
        eq(auditEvents.teamId, teamId),
        eq(auditEvents.action, ACTION),
        eq(auditEvents.targetId, user.id),
        gt(auditEvents.createdAt, now() - HOUR),
      ),
    });
    if (!recent) {
      await recordAudit(db, {
        teamId,
        actorUserId: null,
        action: ACTION,
        targetId: user.id,
        metadata: { name },
      });
    }
  }
}
