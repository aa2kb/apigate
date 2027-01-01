import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { User } from "../../../db/schema";
import { users } from "../../../db/schema";

/** Look up an account by the identity provider user ID. */
export async function findUserByClerkId(db: Db, id: string): Promise<User | undefined> {
  return db.query.users.findFirst({ where: eq(users.clerkUserId, id) });
}
