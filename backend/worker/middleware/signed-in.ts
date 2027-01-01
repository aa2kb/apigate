import { createMiddleware } from "hono/factory";

import { verifySession } from "../auth/clerk";
import { isEmailAllowed, toEmailPolicy } from "../lib/email-policy";
import { apiError } from "../lib/errors";
import { readOnly, writePaused } from "../read-only";
import { TOKEN_PREFIX, userForApiToken } from "../services/api-tokens";
import { findUserByClerkId, userForSession } from "../services/clerk-users";
import { touchUser } from "../services/users";
import type { AppEnv } from "../types";

/**
 * Requires a Clerk session token or a personal API token `apt_…` (Authorization: Bearer): 401 without a valid
 * one, 403 when the email is outside the allowed domains. Puts the users row (linked or created from the session
 * token, or the token's owner) on c.var.user.
 */
export function signedIn() {
  return createMiddleware<AppEnv>(async (c, next) => {
    const paused = readOnly(c.env);
    const bearer = c.req.header("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (bearer?.startsWith(TOKEN_PREFIX)) {
      const owner = await userForApiToken(c.var.db, bearer, { readOnly: paused });
      if (!owner) return c.json(apiError("unauthorized", "Sign in required"), 401);
      if (!isEmailAllowed(owner.email, toEmailPolicy(c.env))) {
        return c.json(apiError("forbidden", "Your email is not allowed to use this app"), 403);
      }
      c.set("user", owner);
      return next();
    }
    const claims = await verifySession(c.env, c.req.raw.headers);
    if (!claims) return c.json(apiError("unauthorized", "Sign in required"), 401);
    if (!isEmailAllowed(claims.email, toEmailPolicy(c.env))) {
      return c.json(apiError("forbidden", "Your email is not allowed to use this app"), 403);
    }
    // Never link by email, provision, synchronize claims or record activity
    // during a snapshot. Only an existing link can identify the member.
    const user = paused
      ? await findUserByClerkId(c.var.db, claims.clerkUserId)
      : await userForSession(c.var.db, claims, c.env.CLERK_SECRET_KEY);
    if (!user) return writePaused(c);
    if (
      user.banned ||
      user.deletedAt !== null ||
      (user.sessionsRevokedAt !== null && (claims.issuedAt ?? 0) <= user.sessionsRevokedAt)
    ) {
      return c.json(apiError("unauthorized", "Sign in required"), 401);
    }
    if (!isEmailAllowed(user.email, toEmailPolicy(c.env))) {
      return c.json(apiError("forbidden", "Your email is not allowed to use this app"), 403);
    }
    if (!paused) c.executionCtx.waitUntil(touchUser(c.var.db, user));
    c.set("user", user);
    await next();
  });
}
