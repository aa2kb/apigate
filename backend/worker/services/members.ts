import { and, eq, isNull, ne, or, sql } from "drizzle-orm";

import type { Db } from "../../db/client";
import { teams, teamMembers, users } from "../../db/schema";
import type { TeamRole } from "../../db/schema";
import { conflict, notFound } from "../lib/errors";
import type { HttpError } from "../lib/errors";
import type { ServiceTransaction } from "./service-transaction";

export type MemberRow = {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  imageUrl: string | null;
  role: TeamRole;
  joinedAt: number;
};

/** List active members in the order they joined. */
export async function listMembers(db: Db, teamId: string): Promise<MemberRow[]> {
  return db
    .select({
      userId: users.id,
      email: users.email,
      firstName: users.firstName,
      lastName: users.lastName,
      imageUrl: users.imageUrl,
      role: teamMembers.role,
      joinedAt: teamMembers.joinedAt,
    })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(and(eq(teamMembers.teamId, teamId), isNull(users.deletedAt)))
    .orderBy(teamMembers.joinedAt);
}

async function ownerCount(db: ServiceTransaction, teamId: string): Promise<number> {
  const rows = await db
    .select({ u: teamMembers.userId })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(
      and(isNull(users.deletedAt), eq(teamMembers.teamId, teamId), eq(teamMembers.role, "owner")),
    );
  return rows.length;
}

async function getRole(db: ServiceTransaction, teamId: string, userId: string): Promise<TeamRole> {
  const [row] = await db
    .select({ role: teamMembers.role })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(
      and(isNull(users.deletedAt), eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)),
    );
  if (!row) throw notFound("Member");
  return row.role;
}

const oneMember = (teamId: string, userId: string): ReturnType<typeof and> =>
  and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId));

/**
 * SQL guard for a write that takes ownership away: it matches an owner's row only while another owner exists.
 * The team lock ensures the count sees the preceding commit, even for changes to different rows.
 */
const keepsAnOwner = (teamId: string): ReturnType<typeof or> =>
  or(
    ne(teamMembers.role, "owner"),
    sql`(select count(*) from ${teamMembers} as owners join users as u on owners.user_id = u.id where u.deleted_at is null and owners.team_id = ${teamId} and owners.role = 'owner') > 1`,
  );

/** Why a guarded write changed nothing: the row is gone, or the guard refused it. */
async function refused(
  db: ServiceTransaction,
  teamId: string,
  userId: string,
  byAdmin = false,
): Promise<HttpError> {
  const row = await db.query.teamMembers.findFirst({ where: oneMember(teamId, userId) });
  if (!row) return conflict("This person is no longer on the team");
  if (byAdmin && row.role === "owner") return conflict("Only owners can change another owner");
  return conflict("A team needs at least one owner");
}

/** Changes a member's role; a team always keeps at least one owner. */
export async function setMemberRole(
  db: Db,
  teamId: string,
  userId: string,
  role: TeamRole,
): Promise<void> {
  return db.transaction(async (tx) => {
    await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).for("update");
    const current = await getRole(tx, teamId, userId);
    if (current === "owner" && role !== "owner" && (await ownerCount(tx, teamId)) <= 1) {
      throw conflict("A team needs at least one owner");
    }
    const changed = await tx
      .update(teamMembers)
      .set({ role })
      .where(and(oneMember(teamId, userId), role === "owner" ? undefined : keepsAnOwner(teamId)))
      .returning({ userId: teamMembers.userId });
    if (changed.length === 0) throw await refused(tx, teamId, userId);
  });
}

/**
 * Removes a member (or lets a member leave); the last owner can't be removed.
 * `byAdmin`: an admin is removing someone else, which must never hit an owner, even one promoted this instant.
 */
export async function removeMember(
  db: Db,
  teamId: string,
  userId: string,
  { byAdmin = false } = {},
): Promise<TeamRole> {
  return db.transaction(async (tx) => {
    await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).for("update");
    const current = await getRole(tx, teamId, userId);
    if (current === "owner" && (await ownerCount(tx, teamId)) <= 1) {
      throw conflict("The last owner can't leave the team");
    }
    const removed = await tx
      .delete(teamMembers)
      .where(
        and(
          oneMember(teamId, userId),
          keepsAnOwner(teamId),
          byAdmin ? ne(teamMembers.role, "owner") : undefined,
        ),
      )
      .returning({ role: teamMembers.role });
    const [member] = removed;
    if (!member) throw await refused(tx, teamId, userId, byAdmin);
    return member.role;
  });
}
