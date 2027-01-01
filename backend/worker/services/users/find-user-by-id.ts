import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { User } from "../../../db/schema";
import { users } from "../../../db/schema";

/** Find a user, including a deactivated account. */
export async function findUserById(db: Db, id: string): Promise<User | undefined> {
  return db.query.users.findFirst({ where: eq(users.id, id) });
}
