import { and, eq, gt } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { integrations } from "../../../db/schema";
import type { Endpoint } from "./tree";

export type DiscoveryScope = {
  integrationId?: string | undefined;
  gatewayId?: string | undefined;
};
export type Page = { limit: number; cursor?: string | undefined };

/** The endpoints of a team, or one of them. A page has one more than its limit when there are more. */
export async function readEndpoints(
  db: Db,
  teamId: string,
  { integrationId, cursor, limit }: DiscoveryScope & Partial<Page>,
): Promise<Endpoint[]> {
  const query = db
    .select({ id: integrations.id, name: integrations.name })
    .from(integrations)
    .where(
      and(
        eq(integrations.teamId, teamId),
        integrationId ? eq(integrations.id, integrationId) : undefined,
        cursor && !integrationId ? gt(integrations.id, cursor) : undefined,
      ),
    );
  return limit === undefined ? query : query.orderBy(integrations.id).limit(limit + 1);
}
