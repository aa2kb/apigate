import { eq, sql } from "drizzle-orm";

import { users } from "../../db/schema";
import type { User } from "../../db/schema";
import type { ServiceTransaction } from "./service-transaction";
/** Serialize first login with a simultaneous webhook. No network calls in the transaction. */
export async function lockAccount(db: ServiceTransaction, id: string): Promise<User | undefined> {
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
  const [row] = await db.select().from(users).where(eq(users.clerkUserId, id)).for("update");
  return row;
}
