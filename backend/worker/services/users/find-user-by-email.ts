import { and, isNull, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { User } from "../../../db/schema";
import { users } from "../../../db/schema";

/** Find the live account using this normalized address. */
export async function findUserByEmail(
  db: Pick<Db, "query">,
  email: string,
): Promise<User | undefined> {
  return db.query.users.findFirst({
    where: and(isNull(users.deletedAt), eq(users.email, email.trim().toLowerCase())),
  });
}
