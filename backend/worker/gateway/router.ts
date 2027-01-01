import { and, eq } from "drizzle-orm";
import type { Context } from "hono";

import { gatewayEndpoints, connections, integrations } from "../../db/schema";
import { now } from "../lib/time";
import { readOnly } from "../read-only";
import { touchGatewayKey, verifyGatewayKey } from "../services/gateway-keys";
import { observeIdentity } from "../services/identity";
import type { AppEnv } from "../types";
import { writePaused } from "../write-paused";
import { routeCall } from "./route-call";

/** The Backend still supports the original, path-based router and single-Worker installations. */
export async function handleRouter(c: Context<AppEnv>): Promise<Response> {
  if (readOnly(c.env)) return writePaused(c);
  const db = c.var.db;
  return routeCall(c, async (teamId, gatewayId, integrationId) => ({
    attached: Boolean(
      await db.query.gatewayEndpoints.findFirst({
        where: and(
          eq(gatewayEndpoints.gatewayId, gatewayId),
          eq(gatewayEndpoints.endpointId, integrationId),
        ),
      }),
    ),
    verify: async (raw) => verifyGatewayKey(db, raw, { teamId, integrationId, gatewayId }),
    async endpoint() {
      const target = await db.query.integrations.findFirst({
        where: and(eq(integrations.id, integrationId), eq(integrations.teamId, teamId)),
      });
      if (!target) return;
      const connection = target.connectionId
        ? await db.query.connections.findFirst({
            where: and(eq(connections.id, target.connectionId), eq(connections.teamId, teamId)),
          })
        : null;
      return { target, connection: connection ?? null, access: null, identity: null };
    },
    async record(usage, { req, body, endpoint }) {
      await Promise.all([
        touchGatewayKey(db, usage.keyId),
        db
          .update(integrations)
          .set({ lastUsedAt: now() })
          .where(eq(integrations.id, integrationId)),
        usage.connectionId
          ? db
              .update(connections)
              .set({ lastUsedAt: now() })
              .where(eq(connections.id, usage.connectionId))
          : undefined,
        endpoint.target.logRequests
          ? observeIdentity({ db, env: c.env }, usage, { request: req, buffer: body })
          : undefined,
      ]);
    },
  }));
}
