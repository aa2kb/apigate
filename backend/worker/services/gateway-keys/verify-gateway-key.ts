import { eq, and } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { GatewayKey } from "../../../db/schema";
import { gatewayKeys, gatewayAccess } from "../../../db/schema";
import { sha256Hex } from "../../lib/hash";
import { defaultGatewayId } from "../../lib/ids";
import { now } from "../../lib/time";
import { KEY_PREFIX } from "./create-gateway-key";

function allowsIntegration(key: GatewayKey, integrationId: string): boolean {
  if (key.revokedAt !== null && key.revokedAt !== 0) return false;
  if (key.expiresAt !== null && key.expiresAt !== 0 && key.expiresAt <= now()) return false;
  return !key.integrationId || key.integrationId === integrationId;
}

/** Finds an active key that may call this integration. */
export async function verifyGatewayKey(
  db: Db,
  rawKey: string,
  {
    teamId,
    integrationId,
    gatewayId = defaultGatewayId(teamId),
  }: { teamId: string; integrationId: string; gatewayId?: string },
): Promise<GatewayKey | null> {
  if (!rawKey.startsWith(KEY_PREFIX)) return null;
  const key = await db.query.gatewayKeys.findFirst({
    where: eq(gatewayKeys.keyHash, await sha256Hex(rawKey)),
  });
  if (!key || key.teamId !== teamId || !allowsIntegration(key, integrationId)) return null;
  const assignment = await db.query.gatewayAccess.findFirst({
    where: and(eq(gatewayAccess.keyId, key.id), eq(gatewayAccess.gatewayId, gatewayId)),
  });
  return assignment ? key : null;
}
