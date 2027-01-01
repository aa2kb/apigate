import { and, eq, isNull } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connectionStates as oauthStates } from "../../../db/schema";

/** Records how a consumed sign-in ended, for the page that is waiting for it. The first outcome stays. */
export async function finishState(
  db: Db,
  state: string,
  outcome: { result: "connected" } | { result: "failed"; error: string },
): Promise<void> {
  await db
    .update(oauthStates)
    .set({ result: outcome.result, error: "error" in outcome ? outcome.error : null })
    .where(and(eq(oauthStates.id, state), isNull(oauthStates.result)));
}
