import { and, isNotNull, isNull } from "drizzle-orm";

import { createDb } from "../../db/client";
import { users } from "../../db/schema";
import { errorCode } from "../lib/error-code";
import { readOnly } from "../read-only";
import type { Bindings } from "../types";
import { writeLog } from "../write-log";
import { reconcileUsers } from "./clerk-users";

/** Keep the error code but keep provider messages out of scheduled Worker failures. */
function reconciliationFailure(error: unknown): Error {
  writeLog({ level: "error", operation: "clerk.reconciliation.failed", error });
  return new Error("Clerk reconciliation failed", { cause: errorCode(error) });
}

/** Run daily directory synchronization or bootstrap accounts missing provider timestamps. */
export async function clerkCatchUp(env: Bindings, scheduledTime: number): Promise<void> {
  if (readOnly(env) || !env.CLERK_INSTANCE_ID || !env.CLERK_SECRET_KEY) return;
  try {
    const db = createDb(env);
    // Bootstrap pre-existing linked rows at the next hourly tick. After that, scan once daily.
    if (
      new Date(scheduledTime).getUTCHours() !== 4 &&
      !(await db.query.users.findFirst({
        columns: { id: true },
        where: and(
          isNotNull(users.clerkUserId),
          isNull(users.deletedAt),
          isNull(users.clerkUpdatedAt),
        ),
      }))
    ) {
      return;
    }
    await reconcileUsers(db, env.CLERK_SECRET_KEY, env.CLERK_INSTANCE_ID);
  } catch (error) {
    throw reconciliationFailure(error);
  }
}
