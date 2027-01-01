import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connections } from "../../../db/schema";
import type { Connection } from "../../../db/schema";
import { now } from "../../lib/time";
import { deleteTokens } from "../tokens/delete-tokens";
import { isComplete } from "./is-complete";

/** Signs a connection out: its tokens are deleted, its settings stay. */
export async function endSignIn(db: Db, connection: Connection): Promise<void> {
  await deleteTokens(db, connection.id);
  await db
    .update(connections)
    .set({ status: isComplete(connection) ? "ready" : "draft", updatedAt: now() })
    .where(eq(connections.id, connection.id));
}
