import { z } from "zod";

/**
 * What the Clerk session token tells us about the user. The email and names are custom claims
 * (clerk/config.json → session.claims), so no Clerk API call is needed per request.
 */
export type SessionClaims = {
  clerkUserId: string;
  email: string;
  firstName: string;
  lastName: string;
  issuedAt?: number;
};

const ClaimsSchema = z.object({
  iat: z.number().int().optional(),
  sub: z.string().startsWith("user_"),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  /** "pending" while the user still has a Clerk task to finish; only active sessions may call the API. */
  sts: z.string().optional(),
});

/** Validated claims, or null when the token lacks what the API needs. */
export function toSessionClaims(payload: unknown): SessionClaims | null {
  const parsed = ClaimsSchema.safeParse(payload);
  if (!parsed.success || (parsed.data.sts && parsed.data.sts !== "active")) return null;
  const claims = parsed.data;
  return {
    ...(claims.iat === undefined || claims.iat === 0 ? {} : { issuedAt: claims.iat * 1000 }),
    clerkUserId: claims.sub,
    email: claims.email,
    firstName: claims.first_name?.trim() ?? "",
    lastName: claims.last_name?.trim() ?? "",
  };
}
