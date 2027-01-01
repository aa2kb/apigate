import type { Context, MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";

import type { User } from "../../db/schema";
import { bearerToken } from "../auth/bearer-token";
import { verifySession } from "../auth/clerk";
import { isEmailAllowed } from "../lib/email-policy";
import { apiError } from "../lib/errors";
import { toEmailPolicy } from "../lib/to-email-policy";
import { readOnly } from "../read-only";
import { TOKEN_PREFIX, userForApiToken } from "../services/api-tokens";
import { findUserByClerkId, userForSession } from "../services/clerk-users";
import { touchUser } from "../services/users";
import type { AppEnv } from "../types";
import { writePaused } from "../write-paused";

/** The caller, or the answer for someone who may not go on. */
type Caller = { user: User } | { refusal: Response };

const signInRequired = (c: Context<AppEnv>): Caller => ({
  refusal: c.json(apiError("unauthorized", "Sign in required"), 401),
});

const emailNotAllowed = (c: Context<AppEnv>): Caller => ({
  refusal: c.json(apiError("forbidden", "Your email is not allowed to use this app"), 403),
});

async function tokenOwner(c: Context<AppEnv>, token: string): Promise<Caller> {
  const user = await userForApiToken(c.var.db, token, { readOnly: readOnly(c.env) });
  if (!user) return signInRequired(c);
  return isEmailAllowed(user.email, toEmailPolicy(c.env)) ? { user } : emailNotAllowed(c);
}

function isBlocked(user: User, issuedAt: number): boolean {
  const { banned, deletedAt, sessionsRevokedAt } = user;
  return (
    banned || deletedAt !== null || (sessionsRevokedAt !== null && issuedAt <= sessionsRevokedAt)
  );
}

async function sessionUser(c: Context<AppEnv>): Promise<Caller> {
  const { env } = c;
  const { db } = c.var;
  const claims = await verifySession(env, c.req.raw.headers);
  if (!claims) return signInRequired(c);
  if (!isEmailAllowed(claims.email, toEmailPolicy(env))) return emailNotAllowed(c);
  // Never link by email, provision, synchronize claims or record activity
  // during a snapshot. Only an existing link can identify the member.
  const isPaused = readOnly(env);
  const user = isPaused
    ? await findUserByClerkId(db, claims.clerkUserId)
    : await userForSession(db, claims, env.CLERK_SECRET_KEY);
  if (!user) return { refusal: writePaused(c) };
  if (isBlocked(user, claims.issuedAt ?? 0)) return signInRequired(c);
  if (!isEmailAllowed(user.email, toEmailPolicy(env))) return emailNotAllowed(c);
  if (!isPaused) c.executionCtx.waitUntil(touchUser(db, user));
  return { user };
}

/**
 * Requires a Clerk session token or a personal API token `apt_…` (Authorization: Bearer): 401 without a valid
 * one, 403 when the email is outside the allowed domains. Puts the users row (linked or created from the session
 * token, or the token's owner) on c.var.user.
 */
export function signedIn(): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    const token = bearerToken(c.req.raw.headers);
    const caller = token?.startsWith(TOKEN_PREFIX)
      ? await tokenOwner(c, token)
      : await sessionUser(c);
    if ("refusal" in caller) return caller.refusal;
    c.set("user", caller.user);
    return next();
  });
}
