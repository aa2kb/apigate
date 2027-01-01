import type { Db } from "../../../db/client";
import type { User } from "../../../db/schema";
import { readClerkUser } from "../../auth/clerk-directory";
import type { SessionClaims } from "../../auth/session-claims";
import { HttpError, conflict } from "../../lib/errors";
import { recordSignInRefused } from "../sign-in-refusals";
import { findUserByClerkId } from "./find-user-by-clerk-id";
import { syncAccount } from "./sync-account";

function matchesProfile(user: User, claims: SessionClaims): boolean {
  return (
    user.email === claims.email &&
    (!claims.firstName || user.firstName === claims.firstName) &&
    (!claims.lastName || user.lastName === claims.lastName)
  );
}

function keepAccount(user: User, claims: SessionClaims): boolean {
  if (user.deletedAt !== null || user.banned) return true;
  if (user.clerkUpdatedAt !== null && (claims.issuedAt ?? 0) <= user.clerkUpdatedAt) return true;
  return matchesProfile(user, claims);
}

/** Session-only installations retain the verified claims path. A stale JWT never undoes a newer webhook. */
export async function userForSession(
  db: Db,
  claims: SessionClaims,
  secret?: string,
): Promise<User> {
  const own = await findUserByClerkId(db, claims.clerkUserId);
  if (own && keepAccount(own, claims)) return own;
  const data = !own && secret ? await readClerkUser(secret, claims.clerkUserId) : claims;
  if (!data || data.email !== claims.email) {
    throw new HttpError(401, "unauthorized", "Sign in required");
  }
  const result = await db.transaction(async (tx) => syncAccount(tx, data, "session"));
  if (!result.user) throw new Error("Missing account");
  if (result.status === "conflict") {
    const error = conflict("This email is linked to another account");
    if (result.user.clerkUserId !== claims.clerkUserId) {
      await recordSignInRefused(db, result.user, error);
    }
    throw error;
  }
  return result.user;
}
