import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connections, integrations } from "../../../db/schema";
import { conflict } from "../../lib/errors";

/** Deleting a connection is refused while endpoints use it: their authentication would silently disappear. */
export async function deleteConnection(db: Db, connectionId: string): Promise<void> {
  const used = await db
    .select({ name: integrations.name })
    .from(integrations)
    .where(eq(integrations.connectionId, connectionId));
  if (used.length > 0) {
    throw conflict(
      `${used.length === 1 ? `Endpoint "${used[0]?.name}" uses` : `${used.length} endpoints use`} this connection. Move ${used.length === 1 ? "it" : "them"} to another connection or to no authentication first.`,
    );
  }
  await db.delete(connections).where(eq(connections.id, connectionId));
}
