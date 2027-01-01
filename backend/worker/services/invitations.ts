import { and, desc, eq, gt, isNull } from "drizzle-orm";

import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import { teamInvitations, teamMembers, teams, users } from "../../db/schema";
import type { TeamInvitation, User } from "../../db/schema";
import { conflict, HttpError, notFound } from "../lib/errors";
import { newId } from "../lib/ids";
import { requirePresent } from "../lib/require-present";
import { DAY, now } from "../lib/time";

export const INVITATION_TTL = 7 * DAY;

export type InvitationView = TeamInvitation & { teamName: string; invitedByName: string };

const view = {
  invitation: teamInvitations,
  teamName: teams.name,
  inviterFirst: users.firstName,
  inviterLast: users.lastName,
  inviterEmail: users.email,
};

function toView(r: {
  invitation: TeamInvitation;
  teamName: string;
  inviterFirst: string;
  inviterLast: string;
  inviterEmail: string;
}): InvitationView {
  const invitedByName = `${r.inviterFirst} ${r.inviterLast}`.trim() || r.inviterEmail;
  return { ...r.invitation, teamName: r.teamName, invitedByName };
}

function baseQuery(db: Db) {
  return db
    .select(view)
    .from(teamInvitations)
    .innerJoin(teams, eq(teams.id, teamInvitations.teamId))
    .innerJoin(users, eq(users.id, teamInvitations.invitedBy));
}

/** Pending, unexpired invitations sent to this email. */
export async function listInvitationsForEmail(db: Db, email: string): Promise<InvitationView[]> {
  const rows = await baseQuery(db)
    .where(
      and(
        eq(teamInvitations.email, email.toLowerCase()),
        eq(teamInvitations.status, "pending"),
        gt(teamInvitations.expiresAt, now()),
      ),
    )
    .orderBy(desc(teamInvitations.createdAt));
  return rows.map(toView);
}

/** Pending invitations of a team. */
export async function listTeamInvitations(db: Db, teamId: string): Promise<InvitationView[]> {
  const rows = await baseQuery(db)
    .where(
      and(
        eq(teamInvitations.teamId, teamId),
        eq(teamInvitations.status, "pending"),
        gt(teamInvitations.expiresAt, now()),
      ),
    )
    .orderBy(desc(teamInvitations.createdAt));
  return rows.map(toView);
}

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

/** Loads a pending invitation addressed to this user. */
async function pendingFor(db: Db, invitationId: string, user: User): Promise<TeamInvitation> {
  const inv = await db.query.teamInvitations.findFirst({
    where: eq(teamInvitations.id, invitationId),
  });
  if (!inv || inv.email !== user.email.toLowerCase()) throw notFound("Invitation");
  if (inv.status !== "pending") throw conflict(`This invitation was already ${inv.status}`);
  if (inv.expiresAt <= now()) throw new HttpError(409, "expired", "This invitation has expired");
  return inv;
}

/** Joins the team (idempotent if already a member). */
export async function acceptInvitation(
  db: Db,
  invitationId: string,
  user: User,
): Promise<TeamInvitation> {
  const inv = await pendingFor(db, invitationId, user);
  const t = now();
  await transaction(db, (tx) => [
    tx
      .insert(teamMembers)
      .values({
        teamId: inv.teamId,
        userId: user.id,
        role: inv.role,
        joinedAt: t,
        invitedBy: inv.invitedBy,
      })
      .onConflictDoNothing(),
    tx
      .update(teamInvitations)
      .set({ status: "accepted", respondedAt: t })
      .where(eq(teamInvitations.id, inv.id)),
  ]);
  return { ...inv, status: "accepted", respondedAt: t };
}

export async function declineInvitation(
  db: Db,
  invitationId: string,
  user: User,
): Promise<TeamInvitation> {
  const inv = await pendingFor(db, invitationId, user);
  await db
    .update(teamInvitations)
    .set({ status: "declined", respondedAt: now() })
    .where(eq(teamInvitations.id, inv.id));
  return inv;
}

/** Revokes a team's pending invitation; returns it. */
export async function revokeInvitation(
  db: Db,
  teamId: string,
  invitationId: string,
): Promise<TeamInvitation> {
  const inv = await db.query.teamInvitations.findFirst({
    where: and(eq(teamInvitations.id, invitationId), eq(teamInvitations.teamId, teamId)),
  });
  if (!inv) throw notFound("Invitation");
  if (inv.status !== "pending") throw conflict(`This invitation was already ${inv.status}`);
  await db
    .update(teamInvitations)
    .set({ status: "revoked", respondedAt: now() })
    .where(eq(teamInvitations.id, inv.id));
  return inv;
}
