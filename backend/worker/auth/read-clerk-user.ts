import { z } from "zod";

import { clerkAnswer } from "./clerk-answer";
import { clerkId, clerkProfile } from "./clerk-profile";
import type { ClerkProfile } from "./clerk-profile";
import { requestClerk } from "./request-clerk";

const userNotFound = z.object({
  errors: z.array(z.object({ code: z.literal("resource_not_found") })).length(1),
});

/** The Clerk user with this id, or null when Clerk says for certain that there is none. */
export async function readClerkUser(secret: string, id: string): Promise<ClerkProfile | null> {
  const response = await requestClerk(secret, `users/${clerkId.parse(id)}`);
  if (response.status === 404 && userNotFound.safeParse(await response.json()).success) return null;
  const user = clerkProfile(await clerkAnswer(response));
  if (user.clerkUserId !== id) throw new Error("Wrong directory user");
  return user;
}
