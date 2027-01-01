import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { gatewayKeys } from "../../../db/schema";
import type { Cipher } from "../../lib/crypto";
import { notFound } from "../../lib/errors";

/** The full key, for copying. Keys created before copy support have no stored copy. */
export async function revealGatewayKey(
  db: Db,
  { teamId, keyId }: { teamId: string; keyId: string },
  cipher: Cipher,
): Promise<string> {
  const row = await db.query.gatewayKeys.findFirst({
    where: and(eq(gatewayKeys.id, keyId), eq(gatewayKeys.teamId, teamId)),
  });
  if (!row?.keyEnc) throw notFound("Key");
  return cipher.decrypt(row.keyEnc);
}
