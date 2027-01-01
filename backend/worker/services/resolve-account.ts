import { and, eq, isNull } from "drizzle-orm";

import { users } from "../../db/schema";
import type { User } from "../../db/schema";
import type { ClerkProfile } from "../auth/clerk-directory";
import type { SessionClaims } from "../auth/session-claims";
import { newId } from "../lib/ids";
import { now } from "../lib/time";
import { lockAccount } from "./lock-account";
import type { ServiceTransaction } from "./service-transaction";

export type Update = ClerkProfile | SessionClaims;
export type Result = {
  status: "created" | "updated" | "ignored" | "deleted" | "conflict";
  user?: User;
};

export type Source = "session" | "directory";
type AccountState = Partial<
  Pick<User, "clerkUpdatedAt" | "banned" | "locked" | "sessionsRevokedAt">
>;
export type Existing = { user: User; state: AccountState; timestamp: Date };

function canLinkAccount(holder: User, source: Source, remote: ClerkProfile | null): boolean {
  return (
    !holder.clerkUserId &&
    !holder.banned &&
    source === "session" &&
    (remote === null || remote.verified)
  );
}
/** Lock the account, or create it if the address has no previous owner. */
export async function resolveAccount(
  db: ServiceTransaction,
  data: Update,
  source: Source,
): Promise<Existing | Result> {
  const { clerkUserId, email, firstName, lastName } = data;
  const remote = "clerkUpdatedAt" in data ? data : null;
  const timestamp = new Date(now());
  const state = remote
    ? {
        clerkUpdatedAt: remote.clerkUpdatedAt,
        banned: remote.banned,
        locked: remote.locked,
        ...(remote.banned && { sessionsRevokedAt: remote.clerkUpdatedAt }),
      }
    : {};
  const user = await lockAccount(db, clerkUserId);
  if (!user) {
    const [added] = await db
      .insert(users)
      .values({
        id: newId("us"),
        clerkUserId,
        email,
        firstName,
        lastName,
        createdAt: timestamp,
        updatedAt: timestamp,
        ...state,
      })
      .onConflictDoNothing()
      .returning();
    if (added) return { status: "created", user: added };
    const [holder] = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)))
      .for("update");
    if (!holder) throw new Error("Retry concurrent account change");
    // A webhook alone can never claim the memberships of a legacy account.
    if (!canLinkAccount(holder, source, remote)) {
      return { status: "conflict", user: holder };
    }
    return { user: holder, state, timestamp };
  }
  return { user, state, timestamp };
}
