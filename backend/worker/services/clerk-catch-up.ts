import { and, isNotNull, isNull } from "drizzle-orm";

import { createDb } from "../../db/client";
import { users } from "../../db/schema";
import { readOnly } from "../read-only";
import type { Bindings } from "../types";
import { reconcileUsers } from "./clerk-users";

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
  } catch {
    console.error("Clerk reconciliation failed");
    throw new Error("Clerk reconciliation failed");
  }
}
