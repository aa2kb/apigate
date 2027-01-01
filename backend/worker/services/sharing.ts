import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";

import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import {
  connections,
  gatewayKeys,
  gateways,
  integrations,
  pathGroups,
  teamMembers,
  users,
} from "../../db/schema";
import type { Team } from "../../db/schema";
import { notFound } from "../lib/errors";
import { defaultGatewayId } from "../lib/ids";
import { requirePresent } from "../lib/require-present";
import type { SharingQuery } from "../schemas-workspace";

const resources = { integrations, connections, keys: gatewayKeys, groups: pathGroups, gateways };
const person = {
  userId: users.id,
  imageUrl: users.imageUrl,
  name: sql<string>`coalesce(nullif(trim(${users.firstName} || ' ' || ${users.lastName}), ''), 'Team member')`,
};

/** Visibility of the list entry is team-wide. Never select private fields, even for admins. */
export async function sharing(db: Db, team: Team, query: z.infer<typeof SharingQuery>) {
  const table = resources[query.kind];
  const ids = [...new Set(query.ids.split(","))];
  const owner =
    query.kind === "gateways"
      ? sql`case when ${gateways.id} = ${defaultGatewayId(team.id)} then ${team.createdBy} else ${gateways.createdBy} end`
      : table.createdBy;
  const inTeam = eq(teamMembers.teamId, team.id);
  // A JSON array costs one binding even for the full batch of 100.
  const [rows, members, [total]] = await transaction(
    db,
    (tx) => [
      tx
        .select({ id: table.id, ...person })
        .from(table)
        .leftJoin(teamMembers, and(inTeam, eq(teamMembers.userId, owner)))
        .leftJoin(users, and(eq(users.id, teamMembers.userId), isNull(users.deletedAt)))
        .where(
          and(
            eq(table.teamId, team.id),
            sql`${table.id} in (select value from jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`,
          ),
        ),
      tx
        .select(person)
        .from(teamMembers)
        .innerJoin(users, and(eq(users.id, teamMembers.userId), isNull(users.deletedAt)))
        .where(inTeam)
        .orderBy(asc(teamMembers.joinedAt), asc(teamMembers.userId))
        .limit(5),
      tx
        .select({ n: count() })
        .from(teamMembers)
        .innerJoin(users, and(eq(users.id, teamMembers.userId), isNull(users.deletedAt)))
        .where(inTeam),
    ],
    "snapshot",
  );
  if (rows.length !== ids.length) throw notFound("Resource");
  const owners = new Map(
    rows.map(({ id, userId, name, imageUrl }) => [id, userId ? { userId, name, imageUrl } : null]),
  );
  const { n } = requirePresent(total, "member count");
  return {
    scope: n > 1 ? ("shared" as const) : ("personal" as const),
    memberCount: n,
    members,
    items: ids.map((id) => ({ id, owner: owners.get(id) ?? null })),
  };
}
