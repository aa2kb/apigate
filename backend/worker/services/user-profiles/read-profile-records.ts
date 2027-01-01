import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";

import { transaction } from "../../../db/client";
import type { Db } from "../../../db/client";
import { gateways, integrations, profileFields, userRequests } from "../../../db/schema";
import type { Profile } from "../../schemas-identity";
import { endpointJoin, gatewayJoin, requestScope } from "./request-scope";

/** One gateway and endpoint that a user called, and when. */
export type SeenScope = Profile["scopes"][number] & {
  readonly profileId: string;
  readonly first: number;
  readonly last: number;
};

/** An encrypted field of a profile. */
export type StoredField = typeof profileFields.$inferSelect;

/** Which profiles of a team to read, and since when. */
export type ProfileSelection = {
  readonly teamId: string;
  readonly ids: readonly string[];
  readonly since: number;
};

type ProfileRecords = {
  readonly seen: readonly SeenScope[];
  readonly stored: readonly StoredField[];
};

function selectScopes(tx: Db, { teamId, ids, since }: ProfileSelection): PromiseLike<SeenScope[]> {
  return tx
    .select({
      ...requestScope,
      profileId: userRequests.profileId,
      first: sql<number>`min(${userRequests.at})`.mapWith(Number),
      last: sql<number>`max(${userRequests.at})`.mapWith(Number),
    })
    .from(userRequests)
    .innerJoin(integrations, endpointJoin)
    .leftJoin(gateways, gatewayJoin)
    .where(
      and(
        eq(userRequests.teamId, teamId),
        inArray(userRequests.profileId, [...ids]),
        gte(userRequests.at, since),
      ),
    )
    .groupBy(
      userRequests.profileId,
      userRequests.gatewayId,
      userRequests.endpointId,
      gateways.name,
      integrations.name,
    );
}

function selectFields(
  tx: Db,
  { teamId, ids, since }: ProfileSelection,
): PromiseLike<StoredField[]> {
  return tx
    .select()
    .from(profileFields)
    .where(
      and(
        eq(profileFields.teamId, teamId),
        inArray(profileFields.profileId, [...ids]),
        gte(profileFields.at, since),
      ),
    )
    .orderBy(desc(profileFields.at));
}

/** Reads from one snapshot where profiles were seen and their encrypted fields, newest field first. */
export async function readProfileRecords(
  db: Db,
  selection: ProfileSelection,
): Promise<ProfileRecords> {
  const [seen, stored] = await transaction(
    db,
    (tx) => [selectScopes(tx, selection), selectFields(tx, selection)],
    "snapshot",
  );
  return { seen, stored };
}
