import { and, desc, eq, isNull, lt, or } from "drizzle-orm";

import type { Db } from "../../db/client";
import { gatewayAccess, gatewayKeys, integrations } from "../../db/schema";
import type { GatewayKey } from "../../db/schema";
import type { Cipher } from "../lib/crypto";
import { badRequest, notFound } from "../lib/errors";
import { sha256Hex } from "../lib/hash";
import { defaultGatewayId, newId, randomSecret } from "../lib/ids";
import { requirePresent } from "../lib/require-present";
import { MINUTE, now } from "../lib/time";

export const KEY_PREFIX = "sgw_";

export type GatewayKeyDto = Omit<GatewayKey, "keyHash" | "keyEnc"> & { copyable: boolean };

export function toKeyDto({ keyHash: _hash, keyEnc, ...rest }: GatewayKey): GatewayKeyDto {
  return { ...rest, copyable: keyEnc !== null };
}

/** Creates a key; the full secret is returned only here. */
export async function createGatewayKey(
  db: Db,
  input: {
    teamId: string;
    name: string;
    integrationId: string | null;
    expiresAt: number | null;
    createdBy: string;
  },
  cipher: Cipher,
): Promise<{ key: string; record: GatewayKey }> {
  if (input.integrationId) {
    const owned = await db.query.integrations.findFirst({
      where: and(eq(integrations.id, input.integrationId), eq(integrations.teamId, input.teamId)),
    });
    if (!owned) throw badRequest("That endpoint isn't in this team");
  }
  if (input.expiresAt !== null && input.expiresAt <= now()) {
    throw badRequest("Expiry must be in the future");
  }
  const key = `${KEY_PREFIX}${randomSecret(32)}`;
  const [record] = await db
    .insert(gatewayKeys)
    .values({
      id: newId("gk"),
      teamId: input.teamId,
      integrationId: input.integrationId,
      name: input.name.trim(),
      prefix: key.slice(0, 12),
      keyHash: await sha256Hex(key),
      keyEnc: await cipher.encrypt(key),
      createdBy: input.createdBy,
      createdAt: now(),
      expiresAt: input.expiresAt,
    })
    .returning();
  return { key, record: requirePresent(record, "new key") };
}

export async function listGatewayKeys(db: Db, teamId: string): Promise<GatewayKey[]> {
  return db
    .select()
    .from(gatewayKeys)
    .where(eq(gatewayKeys.teamId, teamId))
    .orderBy(desc(gatewayKeys.createdAt));
}

/** Deletes a key; router calls with it fail at once. */
export async function deleteGatewayKey(db: Db, teamId: string, keyId: string): Promise<GatewayKey> {
  const [row] = await db
    .delete(gatewayKeys)
    .where(and(eq(gatewayKeys.id, keyId), eq(gatewayKeys.teamId, teamId)))
    .returning();
  if (!row) throw notFound("Key");
  return row;
}

/** The full key, for copying. Keys created before copy support have no stored copy. */
export async function revealGatewayKey(
  db: Db,
  teamId: string,
  keyId: string,
  cipher: Cipher,
): Promise<string> {
  const row = await db.query.gatewayKeys.findFirst({
    where: and(eq(gatewayKeys.id, keyId), eq(gatewayKeys.teamId, teamId)),
  });
  if (!row?.keyEnc) throw notFound("Key");
  return cipher.decrypt(row.keyEnc);
}

/** Finds an active key that may call this integration. */
export async function verifyGatewayKey(
  db: Db,
  rawKey: string,
  teamId: string,
  integrationId: string,
  gatewayId = defaultGatewayId(teamId),
): Promise<GatewayKey | null> {
  if (!rawKey.startsWith(KEY_PREFIX)) return null;
  const key = await db.query.gatewayKeys.findFirst({
    where: eq(gatewayKeys.keyHash, await sha256Hex(rawKey)),
  });
  if (!key || key.revokedAt || key.teamId !== teamId) return null;
  if (key.expiresAt && key.expiresAt <= now()) return null;
  if (key.integrationId && key.integrationId !== integrationId) return null;
  const assignment = await db.query.gatewayAccess.findFirst({
    where: and(eq(gatewayAccess.keyId, key.id), eq(gatewayAccess.gatewayId, gatewayId)),
  });
  return assignment ? key : null;
}

/** Updates last_used_at at most once a minute. */
export async function touchGatewayKey(db: Db, keyId: string): Promise<void> {
  const t = now();
  await db
    .update(gatewayKeys)
    .set({ lastUsedAt: t })
    .where(
      and(
        eq(gatewayKeys.id, keyId),
        or(isNull(gatewayKeys.lastUsedAt), lt(gatewayKeys.lastUsedAt, t - MINUTE)),
      ),
    );
}
