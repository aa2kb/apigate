import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { User } from "../../../db/schema";
import { users } from "../../../db/schema";
import { now, MINUTE } from "../../lib/time";

/** Updates last_seen_at at most every 5 minutes. */
export async function touchUser(db: Db, user: User): Promise<void> {
  const t = now();
  if (user.lastSeenAt !== null && user.lastSeenAt !== 0 && t - user.lastSeenAt < 5 * MINUTE) return;
  await db.update(users).set({ lastSeenAt: t }).where(eq(users.id, user.id));
}
