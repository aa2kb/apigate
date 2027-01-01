import type { Db } from "../../../db/client";
import { integrations } from "../../../db/schema";
import type { Connection, Integration } from "../../../db/schema";
import { newId } from "../../lib/ids";
import { requirePresent } from "../../lib/require-present";
import { now } from "../../lib/time";
import { checkConnected } from "./check-connected";
import { checkSettings } from "./check-settings";
import { checkTransform } from "./check-transform";
import { endpointName } from "./endpoint-name";
import type { EndpointInput } from "./endpoint-settings";
import { findAllowedConnection } from "./find-allowed-connection";
import { normalizeOrigins } from "./normalize-origins";
import { normalizeRoutePath } from "./normalize-route-path";
import { normalizeUpstreamUrl } from "./normalize-upstream-url";
import { routeConflict } from "./route-conflict";

type NewEndpoint = EndpointInput & { teamId: string; createdBy: string };
type NewRow = typeof integrations.$inferInsert;

async function findConnection(
  db: Db,
  { connectionId, teamId }: NewEndpoint,
  upstreamUrl: string,
): Promise<Connection | null> {
  if (!connectionId) return null;
  const connection = await findAllowedConnection(db, { teamId, connectionId, upstreamUrl });
  checkConnected(connection);
  return connection;
}

/** Checks the input and builds the row to save. Settings that are left out take the default of their column. */
async function buildRow(db: Db, input: NewEndpoint): Promise<NewRow> {
  checkSettings(input);
  const upstreamUrl = normalizeUpstreamUrl(input.upstreamUrl);
  const routePath = normalizeRoutePath(input.routePath);
  const connection = await findConnection(db, input, upstreamUrl);
  const transform = input.transform && checkTransform(input.transform, connection);
  const createdAt = now();
  return {
    id: newId("in"),
    teamId: input.teamId,
    provider: "oauth2",
    name: endpointName(input.name, upstreamUrl),
    status: "ready",
    createdBy: input.createdBy,
    createdAt,
    updatedAt: createdAt,
    upstreamUrl,
    connectionId: input.connectionId ?? null,
    routeMethod: input.routeMethod ?? "ANY",
    routePath,
    timeoutSeconds: input.timeoutSeconds,
    rateLimitPerMinute: input.rateLimitPerMinute,
    allowedOrigins: input.allowedOrigins && normalizeOrigins(input.allowedOrigins),
    logRequests: input.logRequests,
    transform,
  };
}

/** Saves a new endpoint. */
export async function createIntegration(db: Db, input: NewEndpoint): Promise<Integration> {
  const row = await buildRow(db, input);
  try {
    const [created] = await db.insert(integrations).values(row).returning();
    return requirePresent(created, "new endpoint");
  } catch (error) {
    throw routeConflict(error);
  }
}
