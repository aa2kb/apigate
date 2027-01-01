import { z } from "zod";

import { isRecord } from "../lib/is-record";
import { clerkAnswer } from "./clerk-answer";
import { clerkProfile } from "./clerk-profile";
import type { ClerkProfile } from "./clerk-profile";
import { requestClerk } from "./request-clerk";

const PAGE_SIZE = 100;
const userCount = z.object({ total_count: z.number().int().nonnegative() });

async function countUsers(secret: string): Promise<number> {
  const answer = await clerkAnswer(await requestClerk(secret, "users/count"));
  return userCount.parse(answer).total_count;
}

async function readPage(secret: string, offset: number, size: number): Promise<ClerkProfile[]> {
  const query = `users?order_by=%2Bcreated_at&limit=${PAGE_SIZE}&offset=${offset}`;
  const page = await clerkAnswer(await requestClerk(secret, query));
  if (!Array.isArray(page) || page.length !== size) throw new Error("Incomplete directory");
  return page.map((user) => clerkProfile(user));
}

/**
 * Every user of the Clerk instance, by id. Throws when the list changes while it is read.
 * Treat the list as an inventory, never as evidence that a missing account was deleted.
 */
export async function readDirectory(
  secret: string,
  instance: string,
): Promise<Map<string, ClerkProfile>> {
  const info = await clerkAnswer(await requestClerk(secret, "instance"));
  if (!isRecord(info) || info.id !== instance) throw new Error("Wrong directory");
  const count = await countUsers(secret);
  const profiles = new Map<string, ClerkProfile>();
  for (let offset = 0; offset < count; offset += PAGE_SIZE) {
    const users = await readPage(secret, offset, Math.min(PAGE_SIZE, count - offset));
    for (const user of users) profiles.set(user.clerkUserId, user);
  }
  if (profiles.size !== count || (await countUsers(secret)) !== count) {
    throw new Error("Directory changed during scan");
  }
  return profiles;
}
