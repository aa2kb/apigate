import { eq, and, isNull, gt } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamInvitation } from "../../../db/schema";
import { users, teamMembers, teamInvitations } from "../../../db/schema";
import { conflict } from "../../lib/errors";
import { newId } from "../../lib/ids";
import { requirePresent } from "../../lib/require-present";
import { DAY, now } from "../../lib/time";

export const INVITATION_TTL = 7 * DAY;

/** Creates an invitation; refuses existing members and duplicate pending invites. */
export async function createInvitation(
  db: Db,
  input: { teamId: string; email: string; role: "admin" | "member"; invitedBy: string },
): Promise<TeamInvitation> {
  const email = input.email.trim().toLowerCase();
  const member = await db
    .select({ id: users.id })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(
      and(eq(teamMembers.teamId, input.teamId), eq(users.email, email), isNull(users.deletedAt)),
    );
  if (member.length > 0) throw conflict("This person is already a member");
  const pending = await db.query.teamInvitations.findFirst({
    where: and(
      eq(teamInvitations.teamId, input.teamId),
      eq(teamInvitations.email, email),
      eq(teamInvitations.status, "pending"),
      gt(teamInvitations.expiresAt, now()),
    ),
  });
  if (pending) throw conflict("This email already has a pending invitation");
  const t = now();
  const [row] = await db
    .insert(teamInvitations)
    .values({
      id: newId("ti"),
      teamId: input.teamId,
      email,
      role: input.role,
      invitedBy: input.invitedBy,
      status: "pending",
      createdAt: t,
      expiresAt: t + INVITATION_TTL,
    })
    .returning();
  return requirePresent(row, "new invitation");
}
