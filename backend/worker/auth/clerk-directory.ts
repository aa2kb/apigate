import { z } from "zod";

export const clerkId = z.string().regex(/^user_[a-zA-Z0-9_-]{1,120}$/);
const profile = z.object({
  id: clerkId,
  updated_at: z.number().int().positive(),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  primary_email_address_id: z.string().min(1),
  email_addresses: z.array(
    z.object({
      id: z.string(),
      email_address: z.string().trim().toLowerCase().pipe(z.email()),
      verification: z.object({ status: z.string() }).nullish(),
    }),
  ),
  banned: z.boolean(),
  locked: z.boolean(),
});

export function clerkProfile(raw: unknown) {
  const data = profile.parse(raw);
  const primary = data.email_addresses.find((e) => e.id === data.primary_email_address_id);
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
export type ClerkProfile = ReturnType<typeof clerkProfile>;

async function read(secret: string, path: string, single = false): Promise<unknown> {
  if (!secret) throw new Error("Missing directory credential");
  // Construct the actual Workers request even under a stubbed fetch. Reject
  // every redirect without forwarding the directory credential to its target.
  const request = new Request(`https://api.clerk.com/v1/${path}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(6000),
    headers: { Authorization: `Bearer ${secret}` },
  });
  const response = await fetch(request);
  if (single && response.status === 404) {
    const body = (await response.json()) as { errors?: { code: string }[] };
    if (body.errors?.length === 1 && body.errors[0]?.code === "resource_not_found") return null;
  }
  if (response.status !== 200) throw new Error("Directory unavailable");
  return response.json();
}

export async function readClerkUser(secret: string, id: string) {
  const data = await read(secret, `users/${clerkId.parse(id)}`, true);
  if (data === null) return null;
  const user = clerkProfile(data);
  if (user.clerkUserId !== id) throw new Error("Wrong directory user");
  return user;
}

// Treat the list as an inventory, never as evidence that a missing account was deleted.
export async function readDirectory(secret: string, instance: string) {
  const info = (await read(secret, "instance")) as { id: string };
  if (info.id !== instance) throw new Error("Wrong directory");
  const size = async () =>
    z
      .object({ total_count: z.number().int().nonnegative() })
      .parse(await read(secret, "users/count")).total_count;
  const count = await size();
  const profiles = new Map<string, ClerkProfile>();
  for (let offset = 0; offset < count; offset += 100) {
    const page = await read(secret, `users?order_by=%2Bcreated_at&limit=100&offset=${offset}`);
    if (!Array.isArray(page) || page.length !== Math.min(100, count - offset)) {
      throw new Error("Incomplete directory");
    }
    for (const raw of page) {
      const user = clerkProfile(raw);
      profiles.set(user.clerkUserId, user);
    }
  }
  if (profiles.size !== count || (await size()) !== count) {
    throw new Error("Directory changed during scan");
  }
  return profiles;
}
