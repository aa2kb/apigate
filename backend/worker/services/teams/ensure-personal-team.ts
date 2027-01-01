import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { Team, User } from "../../../db/schema";
import { teams } from "../../../db/schema";
import { displayName } from "../users";
import { createTeam } from "./create-team";

async function findPersonalTeam(db: Db, userId: string): Promise<Team | undefined> {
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
    return {
      team: await createTeam(db, user, { name: displayName(user), isPersonal: true }),
      created: true,
    };
  } catch (error) {
    // A parallel request created it first (unique index on the personal team).
    const raced = await findPersonalTeam(db, user.id);
    if (raced) return { team: raced, created: false };
    throw error;
  }
}
