import { and, eq, gt, isNotNull, isNull, or } from "drizzle-orm";

import type { Db } from "../../db/client";
import { apiTokens, users } from "../../db/schema";
import type { User } from "../../db/schema";
import { clerkProfile, readClerkUser, readDirectory } from "../auth/clerk-directory";
import type { SessionClaims } from "../auth/session-claims";
import { conflict, HttpError } from "../lib/errors";
import { requirePresent } from "../lib/require-present";
import { now } from "../lib/time";
import { lockAccount } from "./lock-account";
import { resolveAccount } from "./resolve-account";
import type { Result, Source, Update, Existing } from "./resolve-account";
import type { ServiceTransaction } from "./service-transaction";
import { recordSignInRefused } from "./sign-in-refusals";
import { findUserByEmail } from "./users";

/** Look up an account by the identity provider user ID. */
export async function findUserByClerkId(db: Db, id: string): Promise<User | undefined> {
  return db.query.users.findFirst({ where: eq(users.clerkUserId, id) });
}

async function revoke(db: ServiceTransaction, userId: string): Promise<void> {
  const at = now();
  await db
    .update(apiTokens)
    .set({ expiresAt: at })
    .where(
      and(
        eq(apiTokens.userId, userId),
        or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, at)),
      ),
    );
}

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

async function syncAccount(db: ServiceTransaction, data: Update, source: Source): Promise<Result> {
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

async function removeAccount(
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

/** Apply one verified directory event. */
export async function syncEvent(
  db: Db,
  secret: string,
  id: string,
  data: unknown,
  deleted: boolean,
  timestamp: number,
): Promise<"conflict" | "created" | "deleted" | "ignored" | "unknown" | "updated"> {
  if (deleted) {
    return db.transaction(async (tx) => {
      const result = await removeAccount(tx, id, timestamp);
      return result.status;
    });
  }
  const known = await findUserByClerkId(db, id);
  if (known?.deletedAt != null) return "ignored";
  const profile = known ? clerkProfile(data) : await readClerkUser(secret, id);
  if (!profile) return "unknown";
  if (profile.clerkUserId !== id) throw new Error("Unexpected Clerk id");
  const result = await db.transaction(async (tx) => syncAccount(tx, profile, "directory"));
  if (result.status === "conflict" && result.user?.clerkUserId) {
    throw new Error("Email unavailable");
  }
  return result.status;
}

/** Session-only installations retain the verified claims path. A stale JWT never undoes a newer webhook. */
export async function userForSession(
  db: Db,
  claims: SessionClaims,
  secret?: string,
): Promise<User> {
  const own = await findUserByClerkId(db, claims.clerkUserId);
  if (
    own &&
    (own.deletedAt !== null ||
      own.banned ||
      (own.clerkUpdatedAt !== null && (claims.issuedAt ?? 0) <= own.clerkUpdatedAt) ||
      (own.email === claims.email &&
        (!claims.firstName || own.firstName === claims.firstName) &&
        (!claims.lastName || own.lastName === claims.lastName)))
  ) {
    return own;
  }
  const data = !own && secret ? await readClerkUser(secret, claims.clerkUserId) : claims;
  if (!data || data.email !== claims.email) {
    throw new HttpError(401, "unauthorized", "Sign in required");
  }
  const result = await db.transaction(async (tx) => syncAccount(tx, data, "session"));
  if (!result.user) throw new Error("Missing account");
  if (result.status === "conflict") {
    if (result.user.clerkUserId !== claims.clerkUserId) await recordSignInRefused(db, result.user);
    throw conflict("This email is linked to another account");
  }
  return result.user;
}

/** Compare directory accounts before applying changes in a single transaction. */
export async function reconcileUsers(
  db: Db,
  secret: string,
  instance: string,
): Promise<"stopped" | "complete"> {
  const started = now();
  const local = await db
    .select({ id: users.clerkUserId })
    .from(users)
    .where(and(isNotNull(users.clerkUserId), isNull(users.deletedAt)));
  const profiles = await readDirectory(secret, instance);
  const missing: string[] = [];
  for (const { id } of local) {
    if (!id || profiles.has(id)) continue;
    if (await readClerkUser(secret, id)) throw new Error("Incomplete directory");
    missing.push(id);
  }
  if (missing.length > Math.max(1, Math.floor(local.length / 10))) {
    console.warn("Clerk reconciliation stopped", { missing: missing.length, total: local.length });
    return "stopped";
  }
  // Resolve removals before email reuse. Validate the entire scan before changing any row.
  await db.transaction(async (tx) => {
    for (const id of missing.toSorted()) await removeAccount(tx, id, started);
    for (const profile of [...profiles.values()].toSorted((left, right) =>
      left.clerkUserId.localeCompare(right.clerkUserId),
    )) {
      await syncAccount(tx, profile, "directory");
    }
  });
  console.log("Clerk reconciliation complete", { checked: profiles.size, missing: missing.length });
  return "complete";
}
