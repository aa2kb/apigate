import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { GatewayKey } from "../../../db/schema";
import { integrations, gatewayKeys } from "../../../db/schema";
import type { Cipher } from "../../lib/crypto";
import { badRequest } from "../../lib/errors";
import { sha256Hex } from "../../lib/hash";
import { randomSecret, newId } from "../../lib/ids";
import { requirePresent } from "../../lib/require-present";
import { now } from "../../lib/time";

export const KEY_PREFIX = "sgw_";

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
