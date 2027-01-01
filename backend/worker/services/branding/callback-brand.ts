import { eq, and } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { teamBranding, connections } from "../../../db/schema";

/** Look up a public brand ID only for a connection owned by this team. */
export async function callbackBrand(
  db: Db,
  teamId: string,
  connectionId: string,
): Promise<string | undefined> {
  const [row] = await db
    .select({ id: teamBranding.publicId })
    .from(teamBranding)
    .innerJoin(connections, eq(connections.teamId, teamBranding.teamId))
    .where(and(eq(teamBranding.teamId, teamId), eq(connections.id, connectionId)));
  return row?.id;
}
