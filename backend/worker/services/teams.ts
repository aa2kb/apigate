import { and, eq } from "drizzle-orm";

import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import { teamMembers, teams } from "../../db/schema";
import type { Team, TeamRole, User } from "../../db/schema";
import { notFound } from "../lib/errors";
import { newId } from "../lib/ids";
import { now } from "../lib/time";
import { uniqueRandomSlug } from "./team-slugs";
import { displayName } from "./users";

export type Membership = { team: Team; role: TeamRole };

/** Creates a team with `user` as its owner. */
export async function createTeam(
  db: Db,
  user: User,
  name: string,
  isPersonal = false,
): Promise<Team> {
  const t = now();
  const slug = await uniqueRandomSlug(db);
  const team: Team = {
    id: newId("tm"),
    name: name.trim(),
    slug,
    isPersonal,
    createdBy: user.id,
    createdAt: t,
    updatedAt: t,
  };
  await transaction(db, (tx) => [
    tx.insert(teams).values(team),
    tx.insert(teamMembers).values({ teamId: team.id, userId: user.id, role: "owner", joinedAt: t }),
  ]);
  return team;
}

/** Teams the user belongs to, oldest first. */
export async function listMemberships(db: Db, userId: string): Promise<Membership[]> {
  const rows = await db
    .select({ team: teams, role: teamMembers.role })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teamMembers.userId, userId))
    .orderBy(teams.createdAt);
  return rows;
}

export async function getMembership(
  db: Db,
  teamId: string,
  userId: string,
): Promise<Membership | undefined> {
  const [row] = await db
    .select({ team: teams, role: teamMembers.role })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
  return row;
}

export async function renameTeam(db: Db, teamId: string, name: string): Promise<Team> {
  const [row] = await db
    .update(teams)
    .set({ name: name.trim(), updatedAt: now() })
    .where(eq(teams.id, teamId))
    .returning();
  if (!row) throw notFound("Team");
  return row;
}

/** Deletes the team; members, invitations, integrations, tokens and keys cascade. */
export async function deleteTeam(db: Db, teamId: string): Promise<void> {
  await db.delete(teams).where(eq(teams.id, teamId));
}

/** Creates the personal "First Last" team unless the user already has one. */
function findPersonalTeam(db: Db, userId: string) {
  return db.query.teams.findFirst({
    where: and(eq(teams.createdBy, userId), eq(teams.isPersonal, true)),
  });
}

/** Returns the user's personal team, creating it once (a unique index stops concurrent duplicates). */
export async function ensurePersonalTeam(
  db: Db,
  user: User,
): Promise<{ team: Team; created: boolean }> {
  const existing = await findPersonalTeam(db, user.id);
  if (existing) return { team: existing, created: false };
  try {
    return { team: await createTeam(db, user, displayName(user), true), created: true };
  } catch (error) {
    // A parallel request created it first (unique index on the personal team).
    const raced = await findPersonalTeam(db, user.id);
    if (raced) return { team: raced, created: false };
    throw error;
  }
}
