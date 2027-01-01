import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { integrations } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import { connectionsByIds } from "../connections/connections-by-ids";
import type { IntegrationRecord } from "./integration-record";

/** Loads an endpoint of a team with its connection, or throws 404. */
export async function getIntegration(
  db: Db,
  teamId: string,
  integrationId: string,
): Promise<IntegrationRecord> {
  const [integration] = await db
    .select()
    .from(integrations)
    .where(and(eq(integrations.id, integrationId), eq(integrations.teamId, teamId)));
  if (!integration) throw notFound("Endpoint");
  const { connectionId } = integration;
  if (!connectionId) return { integration, connection: null };
  const byId = await connectionsByIds(db, [connectionId]);
  return { integration, connection: byId.get(connectionId) ?? null };
}
