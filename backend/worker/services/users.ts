import { and, eq, isNull } from "drizzle-orm";

import type { Db } from "../../db/client";
import { users } from "../../db/schema";
import type { User } from "../../db/schema";
import { MINUTE, now } from "../lib/time";

/** "First Last", falling back to the email's local part. */
export function displayName(user: Pick<User, "firstName" | "lastName" | "email">): string {
  return `${user.firstName} ${user.lastName}`.trim() || user.email.replace(/@.*$/s, "");
}

/** Find a user, including a deactivated account. */
export async function findUserById(db: Db, id: string): Promise<User | undefined> {
  return db.query.users.findFirst({ where: eq(users.id, id) });
}

/** Find the live account using this normalized address. */
export async function findUserByEmail(
  db: Pick<Db, "query">,
  email: string,
): Promise<User | undefined> {
  return db.query.users.findFirst({
    where: and(isNull(users.deletedAt), eq(users.email, email.trim().toLowerCase())),
  });
}

/** Updates last_seen_at at most every 5 minutes. */
export async function touchUser(db: Db, user: User): Promise<void> {
  const t = now();
  if (user.lastSeenAt && t - user.lastSeenAt < 5 * MINUTE) return;
  await db.update(users).set({ lastSeenAt: t }).where(eq(users.id, user.id));
}
