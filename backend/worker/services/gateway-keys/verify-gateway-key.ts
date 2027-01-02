import { eq, and } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { GatewayKey } from "../../../db/schema";
import { gatewayKeys, gatewayAccess } from "../../../db/schema";
import type { VerifiedKey } from "../../gateway/gateway-call";
import { sha256Hex } from "../../lib/hash";
import { defaultGatewayId } from "../../lib/ids";
import { now } from "../../lib/time";
import { KEY_PREFIX } from "./create-gateway-key";

function isActive({ revokedAt, expiresAt }: GatewayKey): boolean {
  if (revokedAt !== null && revokedAt !== 0) return false;
  return expiresAt === null || expiresAt === 0 || expiresAt > now();
}

/** Finds an active key of this gateway, and whether it may call this integration. */
export async function verifyGatewayKey(
  db: Db,
  rawKey: string,
  {
    teamId,
    integrationId,
    gatewayId = defaultGatewayId(teamId),
  }: { teamId: string; integrationId: string; gatewayId?: string },
): Promise<VerifiedKey | null> {
  if (!rawKey.startsWith(KEY_PREFIX)) return null;
  const key = await db.query.gatewayKeys.findFirst({
    where: eq(gatewayKeys.keyHash, await sha256Hex(rawKey)),
  });
  if (!key || key.teamId !== teamId || !isActive(key)) return null;
  const assignment = await db.query.gatewayAccess.findFirst({
    where: and(eq(gatewayAccess.keyId, key.id), eq(gatewayAccess.gatewayId, gatewayId)),
  });
  if (!assignment) return null;
  const reachesEndpoint = !key.integrationId || key.integrationId === integrationId;
  return { id: key.id, reachesEndpoint };
}
