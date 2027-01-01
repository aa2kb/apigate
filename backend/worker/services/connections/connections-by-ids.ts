import { inArray } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connections } from "../../../db/schema";
import type { Connection } from "../../../db/schema";

/** The connections with these ids (any team): for the endpoint DTOs. */
export async function connectionsByIds(db: Db, ids: string[]): Promise<Map<string, Connection>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select()
    .from(connections)
    .where(inArray(connections.id, [...new Set(ids)]));
  return new Map(rows.map((connection) => [connection.id, connection]));
}
