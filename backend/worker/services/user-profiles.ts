import { and, asc, desc, eq, gte, sql } from "drizzle-orm";

import { userRequests } from "../../db/schema";
import { DAY } from "../lib/time";
import type { Directory, Profile } from "../schemas-identity";
import type { ProfileSource } from "./user-profiles/profile-source";
import { readProfiles } from "./user-profiles/read-profiles";
import { readRetentionDays } from "./user-profiles/read-retention-days";

type UserQuery = {
  readonly gatewayId?: string | undefined;
  readonly integrationId?: string | undefined;
  readonly q?: string | undefined;
  readonly offset?: number | undefined;
};

const PAGE_SIZE = 25;

function matchesSearch(profile: Profile, search: string): boolean {
  const { displayName, email, firstName, id, lastName } = profile;
  return [id, `${firstName} ${lastName}`, email, displayName].some((value) =>
    value.toLowerCase().includes(search),
  );
}

/** Lists a page of a team's identified users, the most recently seen first. */
export async function listUsers(source: ProfileSource, query: UserQuery): Promise<Directory> {
  const time = Date.now();
  const { db, teamId } = source;
  const days = await readRetentionDays(db, teamId);
  const since = time - days * DAY;
  const offset = query.offset ?? 0;
  const rows = await db
    .select({ id: userRequests.profileId })
    .from(userRequests)
    .where(
      and(
        eq(userRequests.teamId, teamId),
        gte(userRequests.at, since),
        query.gatewayId ? eq(userRequests.gatewayId, query.gatewayId) : undefined,
        query.integrationId ? eq(userRequests.endpointId, query.integrationId) : undefined,
      ),
    )
    .groupBy(userRequests.profileId)
    .orderBy(desc(sql`max(${userRequests.at})`), asc(userRequests.profileId))
    .limit(PAGE_SIZE + 1)
    .offset(offset);
  const ids = rows.slice(0, PAGE_SIZE).map(({ id }) => id);
  const users = await readProfiles(source, ids, since);
  const search = query.q?.trim().toLowerCase();
  return {
    users: users.filter((user) => !search || matchesSearch(user, search)),
    next: rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null,
    days,
  };
}
