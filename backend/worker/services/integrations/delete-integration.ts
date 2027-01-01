import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { integrations } from "../../../db/schema";

/** Deletes an endpoint. */
export async function deleteIntegration(db: Db, integrationId: string): Promise<void> {
  await db.delete(integrations).where(eq(integrations.id, integrationId));
}
