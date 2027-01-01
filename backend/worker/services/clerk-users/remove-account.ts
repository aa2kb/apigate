import { eq } from "drizzle-orm";

import { users } from "../../../db/schema";
import { now } from "../../lib/time";
import { lockAccount } from "../lock-account";
import type { Result } from "../resolve-account";
import type { ServiceTransaction } from "../service-transaction";
import { revoke } from "./revoke";

/** Mark the account deleted and revoke active tokens unless this event is stale. */
export async function removeAccount(
  db: ServiceTransaction,
  id: string,
  timestamp: number,
): Promise<Result> {
  const user = await lockAccount(db, id);
  if (user?.deletedAt !== null || (user.clerkUpdatedAt ?? 0) > timestamp) {
    return { status: "ignored" };
  }
  await db
    .update(users)
    .set({ deletedAt: timestamp, updatedAt: new Date(now()) })
    .where(eq(users.id, user.id));
  await revoke(db, user.id);
  return { status: "deleted" };
}
