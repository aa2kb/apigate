import { and, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";

import type { Db } from "../../db/client";
import { apiTokens, users } from "../../db/schema";
import type { User } from "../../db/schema";
import { clerkProfile, readClerkUser, readDirectory } from "../auth/clerk-directory";
import type { ClerkProfile } from "../auth/clerk-directory";
import type { SessionClaims } from "../auth/session-claims";
import { conflict, HttpError } from "../lib/errors";
import { newId } from "../lib/ids";
import { requirePresent } from "../lib/require-present";
import { now } from "../lib/time";
import { recordSignInRefused } from "./sign-in-refusals";
import { findUserByEmail } from "./users";

export function findUserByClerkId(db: Db, id: string): Promise<User | undefined> {
  return db.query.users.findFirst({ where: eq(users.clerkUserId, id) });
}

type Update = ClerkProfile | SessionClaims;
type Result = { status: "created" | "updated" | "ignored" | "deleted" | "conflict"; user?: User };

// Serialize first login with a simultaneous webhook. No network calls in the transaction.
async function lock(db: Db, id: string) {
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
  const [row] = await db.select().from(users).where(eq(users.clerkUserId, id)).for("update");
  return row as User | undefined;
}

async function revoke(db: Db, userId: string) {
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

async function save(db: Db, data: Update, signIn = false): Promise<Result> {
  const { clerkUserId, email, firstName, lastName } = data;
  const remote = "clerkUpdatedAt" in data ? data : null;
  const t = new Date(now());
  const state = remote
    ? {
        clerkUpdatedAt: remote.clerkUpdatedAt,
        banned: remote.banned,
        locked: remote.locked,
        ...(remote.banned && { sessionsRevokedAt: remote.clerkUpdatedAt }),
      }
    : {};
  let user = await lock(db, clerkUserId);
  if (!user) {
    const [added] = await db
      .insert(users)
      .values({
        id: newId("us"),
        clerkUserId,
        email,
        firstName,
        lastName,
        createdAt: t,
        updatedAt: t,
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
    if (holder.clerkUserId || holder.banned || !signIn || (remote && !remote.verified)) {
      return { status: "conflict", user: holder };
    }
    user = holder;
  }
  if (user.deletedAt !== null) return { status: "ignored", user };
  if (user.clerkUserId && user.clerkUpdatedAt !== null) {
    const stale =
      "clerkUpdatedAt" in data
        ? data.clerkUpdatedAt < user.clerkUpdatedAt ||
          (data.clerkUpdatedAt === user.clerkUpdatedAt && user.email === email)
        : (data.issuedAt ?? 0) <= user.clerkUpdatedAt;
    if (stale) return { status: "ignored", user };
  }
  if (!remote && user.banned) return { status: "ignored", user };
  const occupied = user.email !== email && (await findUserByEmail(db, email));
  const [saved] = await db
    .update(users)
    .set({
      clerkUserId,
      email: occupied ? user.email : email,
      ...state,
      updatedAt: t,
      firstName: remote ? firstName : firstName || user.firstName,
      lastName: remote ? lastName : lastName || user.lastName,
    })
    .where(eq(users.id, user.id))
    .returning();
  const updated = requirePresent(saved, "locked user");
  if (remote?.banned) await revoke(db, updated.id);
  return { status: occupied && !signIn ? "conflict" : "updated", user: updated };
}

async function remove(db: Db, id: string, timestamp: number): Promise<Result> {
  const user = await lock(db, id);
  if (!user || user.deletedAt !== null || (user.clerkUpdatedAt ?? 0) > timestamp) {
    return { status: "ignored" };
  }
  await db
    .update(users)
    .set({ deletedAt: timestamp, updatedAt: new Date(now()) })
    .where(eq(users.id, user.id));
  await revoke(db, user.id);
  return { status: "deleted" };
}

export async function syncEvent(
  db: Db,
  secret: string,
  id: string,
  data: unknown,
  deleted: boolean,
  timestamp: number,
) {
  if (deleted) return db.transaction(async (tx) => (await remove(tx, id, timestamp)).status);
  const known = await findUserByClerkId(db, id);
  if (known?.deletedAt != null) return "ignored";
  const profile = known ? clerkProfile(data) : await readClerkUser(secret, id);
  if (!profile) return "unknown";
  if (profile.clerkUserId !== id) throw new Error("Unexpected Clerk id");
  const result = await db.transaction((tx) => save(tx, profile));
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
  const result = await db.transaction((tx) => save(tx, data, true));
  if (!result.user) throw new Error("Missing account");
  if (result.status === "conflict") {
    if (result.user.clerkUserId !== claims.clerkUserId) await recordSignInRefused(db, result.user);
    throw conflict("This email is linked to another account");
  }
  return result.user;
}

export async function reconcileUsers(db: Db, secret: string, instance: string) {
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
    for (const id of missing.sort()) await remove(tx, id, started);
    for (const p of [...profiles.values()].sort((a, b) =>
      a.clerkUserId.localeCompare(b.clerkUserId),
    )) {
      await save(tx, p);
    }
  });
  console.log("Clerk reconciliation complete", { checked: profiles.size, missing: missing.length });
  return "complete";
}
