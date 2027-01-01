import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { GatewayKey } from "../../../db/schema";
import { gatewayKeys } from "../../../db/schema";
import { notFound } from "../../lib/errors";

/** Deletes a key; router calls with it fail at once. */
export async function deleteGatewayKey(db: Db, teamId: string, keyId: string): Promise<GatewayKey> {
  const [row] = await db
    .delete(gatewayKeys)
    .where(and(eq(gatewayKeys.id, keyId), eq(gatewayKeys.teamId, teamId)))
    .returning();
  if (!row) throw notFound("Key");
  return row;
}
