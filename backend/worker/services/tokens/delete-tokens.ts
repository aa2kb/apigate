import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connectionTokens } from "../../../db/schema";

/** Forgets the tokens of a connection. */
export async function deleteTokens(db: Db, connectionId: string): Promise<void> {
  await db.delete(connectionTokens).where(eq(connectionTokens.connectionId, connectionId));
}
