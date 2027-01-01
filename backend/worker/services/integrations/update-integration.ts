import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { integrations } from "../../../db/schema";
import type { Connection, Integration } from "../../../db/schema";
import { badRequest, notFound } from "../../lib/errors";
import { now } from "../../lib/time";
import { connectionsByIds } from "../connections/connections-by-ids";
import { checkConnected } from "./check-connected";
import { checkSettings } from "./check-settings";
import { checkTransform } from "./check-transform";
import type { EndpointPatch } from "./endpoint-settings";
import { findAllowedConnection } from "./find-allowed-connection";
import { normalizeOrigins } from "./normalize-origins";
import { normalizeRoutePath } from "./normalize-route-path";
import { normalizeUpstreamUrl } from "./normalize-upstream-url";
import { routeConflict } from "./route-conflict";

type Target = Pick<Integration, "upstreamUrl" | "connectionId">;

/** An endpoint, the patch for it, and where it will send calls once the patch is applied. */
type Update = { current: Integration; patch: EndpointPatch; target: Target };

/** The connection to check the new rules against; null when nothing needs it. It is checked again when it is newly attached or the destination moves. */
async function findConnection(
  db: Db,
  { current, patch, target }: Update,
): Promise<Connection | null> {
  const { connectionId, upstreamUrl } = target;
  if (!connectionId) return null;
  if (!upstreamUrl) throw badRequest("Set the destination URL before choosing a connection.");
  const isNew = connectionId !== current.connectionId;
  if (isNew || upstreamUrl !== current.upstreamUrl) {
    const { teamId } = current;
    const connection = await findAllowedConnection(db, { teamId, connectionId, upstreamUrl });
    if (isNew) checkConnected(connection);
    return connection;
  }
  if (!patch.transform) return null;
  const byId = await connectionsByIds(db, [connectionId]);
  return byId.get(connectionId) ?? null;
}

function patchedTarget(current: Integration, patch: EndpointPatch): Target {
  return {
    upstreamUrl:
      patch.upstreamUrl === undefined
        ? current.upstreamUrl
        : normalizeUpstreamUrl(patch.upstreamUrl),
    connectionId: patch.connectionId === undefined ? current.connectionId : patch.connectionId,
  };
}

function patchedSettings(
  current: Integration,
  patch: EndpointPatch,
): Pick<Integration, "timeoutSeconds" | "rateLimitPerMinute" | "allowedOrigins" | "logRequests"> {
  return {
    timeoutSeconds: patch.timeoutSeconds ?? current.timeoutSeconds,
    rateLimitPerMinute: patch.rateLimitPerMinute ?? current.rateLimitPerMinute,
    allowedOrigins: patch.allowedOrigins
      ? normalizeOrigins(patch.allowedOrigins)
      : current.allowedOrigins,
    logRequests: patch.logRequests ?? current.logRequests,
  };
}

/** Checks the patch and builds the columns to write. Columns that are left out keep their value. */
async function buildChange(
  db: Db,
  current: Integration,
  patch: EndpointPatch,
): Promise<Partial<Integration>> {
  checkSettings(patch);
  if (patch.name !== undefined && !patch.name.trim()) throw badRequest("Name can't be empty");
  const target = patchedTarget(current, patch);
  const connection = await findConnection(db, { current, patch, target });
  return {
    ...target,
    name: patch.name?.trim() ?? current.name,
    routeMethod: patch.routeMethod ?? current.routeMethod,
    transform: patch.transform ? checkTransform(patch.transform, connection) : current.transform,
    routePath:
      patch.routePath === undefined ? current.routePath : normalizeRoutePath(patch.routePath),
    ...patchedSettings(current, patch),
    updatedAt: now(),
  };
}

/** Applies a patch to one endpoint. Only this endpoint changes: other endpoints on the same connection keep their settings. */
export async function updateIntegration(
  db: Db,
  current: Integration,
  patch: EndpointPatch,
): Promise<Integration> {
  const change = await buildChange(db, current, patch);
  try {
    const [row] = await db
      .update(integrations)
      .set(change)
      .where(eq(integrations.id, current.id))
      .returning();
    if (!row) throw notFound("Endpoint");
    return row;
  } catch (error) {
    throw routeConflict(error);
  }
}
