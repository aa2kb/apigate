import type { Db } from "../../../db/client";
import { transaction } from "../../../db/client";
import type { User, Team } from "../../../db/schema";
import { teams, teamMembers } from "../../../db/schema";
import { newId } from "../../lib/ids";
import { now } from "../../lib/time";
import { uniqueRandomSlug } from "../team-slugs";

/** Creates a team with `user` as its owner. */
export async function createTeam(
  db: Db,
  user: User,
  { name, isPersonal = false }: { name: string; isPersonal?: boolean },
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
