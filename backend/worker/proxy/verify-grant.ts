import type { Grant } from "../directory/snapshot";
import { sha256Hex } from "../lib/hash";
import { isId } from "../lib/is-id";
import { now } from "../lib/time";

function isExpired({ expiresAt }: Grant): boolean {
  return expiresAt !== null && (!Number.isSafeInteger(expiresAt) || expiresAt <= now());
}

/** The published gateway key that a caller sent, when it is valid for the endpoint. */
export async function verifyGrant(
  grants: readonly Grant[],
  endpointId: string,
  raw: string,
): Promise<{ id: string } | null> {
  if (!raw.startsWith("sgw_")) return null;
  const hash = await sha256Hex(raw);
  const grant = grants.find(({ keyHash }) => keyHash === hash);
  if (!grant || !isId("gk", grant.id) || isExpired(grant)) return null;
  const reachesEndpoint = grant.integrationId === null || grant.integrationId === endpointId;
  return reachesEndpoint ? { id: grant.id } : null;
}
