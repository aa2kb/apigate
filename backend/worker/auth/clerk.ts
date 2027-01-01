/**
 * Clerk session tokens: the web app sends `Authorization: Bearer <token>` (src/lib/api.ts). Verified with
 * CLERK_JWT_KEY when set (networkless), otherwise with the JWKS fetched using CLERK_SECRET_KEY (cached).
 */
import { verifyToken } from "@clerk/backend";

import { errorCode } from "../lib/error-code";
import { writeLog } from "../write-log";
import { toSessionClaims } from "./session-claims";
import type { SessionClaims } from "./session-claims";

export type ClerkEnv = {
  CLERK_SECRET_KEY?: string;
  /** PEM public key of the instance: verifies tokens without a network call (tests use their own). */
  CLERK_JWT_KEY?: string;
  /** Comma-separated origins allowed in the token's azp claim (production: https://apigate.dev). Empty = not checked. */
  CLERK_AUTHORIZED_PARTIES?: string;
};

/** The token after "Bearer ", if any. */
export function bearerToken(headers: Headers): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(headers.get("authorization") ?? "");
  return match?.[1] ?? null;
}

export function authorizedParties(env: ClerkEnv): string[] | undefined {
  const list = (env.CLERK_AUTHORIZED_PARTIES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

/**
 * The signed-in user's claims, or null for a missing, invalid, expired or pending session.
 * Throws (500) when neither key is configured, so a Worker without its Clerk secret fails loudly (smoke test).
 */
export async function verifySession(
  env: ClerkEnv,
  headers: Headers,
): Promise<SessionClaims | null> {
  const token = bearerToken(headers);
  if (!token) return null;
  if (!env.CLERK_JWT_KEY && !env.CLERK_SECRET_KEY) {
    throw new Error("Clerk is not configured: CLERK_SECRET_KEY is missing");
  }
  try {
    const payload = await verifyToken(token, {
      jwtKey: env.CLERK_JWT_KEY || undefined,
      secretKey: env.CLERK_SECRET_KEY || undefined,
      authorizedParties: authorizedParties(env),
    });
    return toSessionClaims(payload);
  } catch (error) {
    // A bad or expired token is an everyday 401. Anything else, such as keys that did not load, is ours to fix.
    if (!errorCode(error).startsWith("token-")) {
      writeLog({ level: "error", operation: "auth.session", error });
    }
    return null;
  }
}
