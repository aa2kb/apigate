import { z } from "zod";

/** The id of a Clerk user. */
export const clerkId = z.string().regex(/^user_[a-zA-Z0-9_-]{1,120}$/);
const emailAddress = z.object({
  id: z.string(),
  email_address: z.string().trim().toLowerCase().pipe(z.email()),
  verification: z.object({ status: z.string() }).nullish(),
});
const profile = z.object({
  id: clerkId,
  updated_at: z.number().int().positive(),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  primary_email_address_id: z.string().min(1),
  email_addresses: z.array(emailAddress),
  banned: z.boolean(),
  locked: z.boolean(),
});

/** What we keep of a Clerk user. */
export type ClerkProfile = {
  clerkUserId: string;
  email: string;
  verified: boolean;
  firstName: string;
  lastName: string;
  banned: boolean;
  locked: boolean;
  clerkUpdatedAt: number;
};

/** Checks a user as Clerk sends it, and takes the fields we keep. */
export function clerkProfile(raw: unknown): ClerkProfile {
  const data = profile.parse(raw);
  const primary = data.email_addresses.find(
    (address) => address.id === data.primary_email_address_id,
  );
  if (!primary) throw new Error("Missing primary address");
  return {
    clerkUserId: data.id,
    email: primary.email_address,
    verified: primary.verification?.status === "verified",
    firstName: data.first_name?.trim() ?? "",
    lastName: data.last_name?.trim() ?? "",
    banned: data.banned,
    locked: data.locked,
    clerkUpdatedAt: data.updated_at,
  };
}
