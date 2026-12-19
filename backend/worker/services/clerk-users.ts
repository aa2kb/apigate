/**
 * Keeps the users row in step with the Clerk session (docs/auth.md). Clerk owns sign-in, email and names;
 * our row (us_…) owns teams, memberships, photo and activity. Rows are linked by clerk_user_id. A row that
 * has none yet is linked on sign-in by its (Clerk-verified) email; a row linked to another Clerk user is never
 * taken over.
 */
import { and, eq, isNull } from "drizzle-orm";
import type { SessionClaims } from "../auth/session-claims";
import type { Db } from "../../db/client";
import { users, type User } from "../../db/schema";
import { conflict } from "../lib/errors";
import { newId } from "../lib/ids";
import { now } from "../lib/time";
import { recordSignInRefused } from "./sign-in-refusals";
import { findUserByEmail } from "./users";

export function findUserByClerkId(db: Db, clerkUserId: string): Promise<User | undefined> {
  return db.query.users.findFirst({ where: eq(users.clerkUserId, clerkUserId) });
}

/** Fields of `user` that differ from the claims. Empty names in the token never clear stored names. */
export function changesFromClaims(user: User, claims: SessionClaims, emailTaken: boolean): Partial<User> {
  const changes: Partial<User> = {};
  if (user.email !== claims.email && !emailTaken) changes.email = claims.email;
  if (claims.firstName && user.firstName !== claims.firstName) changes.firstName = claims.firstName;
  if (claims.lastName && user.lastName !== claims.lastName) changes.lastName = claims.lastName;
  return changes;
}

async function applyClaims(db: Db, user: User, claims: SessionClaims): Promise<User> {
  const holder = user.email === claims.email ? undefined : await findUserByEmail(db, claims.email);
  const changes = changesFromClaims(user, claims, Boolean(holder && holder.id !== user.id));
  if (!Object.keys(changes).length) return user;
  const updated = { ...changes, updatedAt: new Date(now()) };
  await db.update(users).set(updated).where(eq(users.id, user.id));
  return { ...user, ...updated };
}

/**
 * The row holding the session's email, for a Clerk id that no row had a moment ago: linked only while the row
 * has no clerk_user_id (of two parallel sign-ins one wins), else refused with 409.
 */
async function linkByEmail(db: Db, user: User, claims: SessionClaims): Promise<User> {
  if (!user.clerkUserId) {
    await db
      .update(users)
      .set({ clerkUserId: claims.clerkUserId, updatedAt: new Date(now()) })
      .where(and(eq(users.id, user.id), isNull(users.clerkUserId)));
  }
  const linked = await findUserByClerkId(db, claims.clerkUserId);
  if (linked) return applyClaims(db, linked, claims);
  await recordSignInRefused(db, user);
  throw conflict("This email is linked to another account");
}

async function createUser(db: Db, claims: SessionClaims): Promise<User> {
  const t = new Date(now());
  await db
    .insert(users)
    .values({ id: newId("us"), clerkUserId: claims.clerkUserId, email: claims.email, firstName: claims.firstName, lastName: claims.lastName, createdAt: t, updatedAt: t })
    .onConflictDoNothing();
  // A parallel first request may have created or linked the row: read whichever exists.
  const own = await findUserByClerkId(db, claims.clerkUserId);
  if (own) return own;
  const holder = await findUserByEmail(db, claims.email);
  if (!holder) throw new Error("Could not create the user");
  return linkByEmail(db, holder, claims);
}

/** The users row of a verified Clerk session: found by Clerk id, else linked by email, else created. */
export async function userForSession(db: Db, claims: SessionClaims): Promise<User> {
  const own = await findUserByClerkId(db, claims.clerkUserId);
  if (own) return applyClaims(db, own, claims);
  const holder = await findUserByEmail(db, claims.email);
  return holder ? linkByEmail(db, holder, claims) : createUser(db, claims);
}
