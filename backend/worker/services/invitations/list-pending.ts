import type { SQL } from "drizzle-orm";
import { eq, and, gt, desc } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamInvitation } from "../../../db/schema";
import { teamInvitations, teams, users } from "../../../db/schema";
import { now } from "../../lib/time";

export type InvitationView = TeamInvitation & { teamName: string; invitedByName: string };

const view = {
  invitation: teamInvitations,
  teamName: teams.name,
  inviterFirst: users.firstName,
  inviterLast: users.lastName,
  inviterEmail: users.email,
};

type InvitationRow = {
  invitation: TeamInvitation;
  teamName: string;
  inviterFirst: string;
  inviterLast: string;
  inviterEmail: string;
};

function toView(row: InvitationRow): InvitationView {
  const invitedByName = `${row.inviterFirst} ${row.inviterLast}`.trim() || row.inviterEmail;
  return { ...row.invitation, teamName: row.teamName, invitedByName };
}

/** Pending invitations for a recipient or a team, newest first. */
export async function listPending(db: Db, filter: SQL): Promise<InvitationView[]> {
  const rows = await db
    .select(view)
    .from(teamInvitations)
    .innerJoin(teams, eq(teams.id, teamInvitations.teamId))
    .innerJoin(users, eq(users.id, teamInvitations.invitedBy))
    .where(and(filter, eq(teamInvitations.status, "pending"), gt(teamInvitations.expiresAt, now())))
    .orderBy(desc(teamInvitations.createdAt));
  return rows.map((row) => toView(row));
}
