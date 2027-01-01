import { eq } from "drizzle-orm";

import type { User } from "../../../db/schema";
import { users } from "../../../db/schema";
import { requirePresent } from "../../lib/require-present";
import type { Update, Existing, Source, Result } from "../resolve-account";
import { resolveAccount } from "../resolve-account";
import type { ServiceTransaction } from "../service-transaction";
import { findUserByEmail } from "../users";
import { revoke } from "./revoke";

function isStaleUpdate(user: User, data: Update): boolean {
  if (user.deletedAt !== null) return true;
  if (!user.clerkUserId || user.clerkUpdatedAt === null) return false;
  if (!("clerkUpdatedAt" in data)) return (data.issuedAt ?? 0) <= user.clerkUpdatedAt;
  return (
    data.clerkUpdatedAt < user.clerkUpdatedAt ||
    (data.clerkUpdatedAt === user.clerkUpdatedAt && user.email === data.email)
  );
}

async function updateAccount(
  db: ServiceTransaction,
  account: Existing,
  data: Update,
): Promise<{ occupied: boolean; saved: User | undefined }> {
  const { user, state, timestamp } = account;
  const { clerkUserId, email, firstName, lastName } = data;
  const remote = "clerkUpdatedAt" in data;
  const occupied = user.email !== email && Boolean(await findUserByEmail(db, email));
  const [saved] = await db
    .update(users)
    .set({
      clerkUserId,
      email: occupied ? user.email : email,
      ...state,
      updatedAt: timestamp,
      firstName: remote ? firstName : firstName || user.firstName,
      lastName: remote ? lastName : lastName || user.lastName,
    })
    .where(eq(users.id, user.id))
    .returning();

  return { occupied, saved };
}

/** Reconcile one identity update while holding the account lock. */
export async function syncAccount(
  db: ServiceTransaction,
  data: Update,
  source: Source,
): Promise<Result> {
  const account = await resolveAccount(db, data, source);
  if ("status" in account) return account;
  const { user } = account;
  const remote = "clerkUpdatedAt" in data ? data : null;

  if (isStaleUpdate(user, data) || (!remote && user.banned)) return { status: "ignored", user };
  const { occupied, saved } = await updateAccount(db, account, data);
  const updated = requirePresent(saved, "locked user");
  if (remote?.banned) await revoke(db, updated.id);
  return { status: occupied && source !== "session" ? "conflict" : "updated", user: updated };
}
