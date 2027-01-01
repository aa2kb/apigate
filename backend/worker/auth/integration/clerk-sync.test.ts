import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createDb } from "../../../db/client";
import { teamMembers, users } from "../../../db/schema";
import { requirePresent } from "../../lib/require-present";
import { OnboardingSchema } from "../../schemas";
import { createApiToken, listApiTokens } from "../../services/api-tokens";
import { findUserByClerkId, reconcileUsers, userForSession } from "../../services/clerk-users";
import { listMembers } from "../../services/members";
import { findUserByEmail } from "../../services/users";
import { query } from "../../test/postgres";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { signIn } from "../../test/sign-in";
import { deliverWebhook, instance } from "./deliver-webhook";
import { profile } from "./profile";

const db = createDb(env);
const missing = (): Response =>
  Response.json({ errors: [{ code: "resource_not_found" }] }, { status: 404 });
afterEach(() => vi.restoreAllMocks());

describe("signed Clerk updates", () => {
  it("rejects forged, stale, oversized, misdirected or unconfigured delivery before lookup", async () => {
    const lookup = vi.spyOn(globalThis, "fetch");
    const data = profile("user_invalid");
    for (const options of [{ tamper: true }, { age: 301 }, { wrong: true }]) {
      expect(await deliverWebhook(data, undefined, options)).toBe(400);
    }
    expect(await deliverWebhook(data, undefined, { size: 262_145 })).toBe(413);
    expect(await deliverWebhook(data, undefined, { secret: "" })).toBe(503);
    expect(await deliverWebhook(data, undefined, { pause: true })).toBe(503);
    expect(lookup).not.toHaveBeenCalled();
    expect(await findUserByClerkId(db, data.id)).toBeUndefined();
  });

  it("uses a runtime-valid request and refuses to follow directory redirects", async () => {
    const lookup = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.redirect("https://other.example/"));
    const data = profile("user_redirect");
    expect(await deliverWebhook(data, "user.created")).toBe(503);
    expect(lookup).toHaveBeenCalledTimes(1);
    const req = lookup.mock.calls[0]?.[0];
    if (!(req instanceof Request)) throw new TypeError("Missing Clerk request");
    expect(req.url).toBe(`https://api.clerk.com/v1/users/${data.id}`);
    expect(req.redirect).toBe("manual");
    expect(await findUserByClerkId(db, data.id)).toBeUndefined();
  });

  it("checks an unknown account with Clerk first and never invents one for a sample", async () => {
    const data = profile("user_sample");
    const lookup = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(missing());
    expect(await deliverWebhook(data, "user.created")).toBe(200);
    expect(await findUserByClerkId(db, data.id)).toBeUndefined();
    lookup.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await deliverWebhook(data)).toBe(503);
    lookup.mockResolvedValueOnce(Response.json({ ...data, first_name: "Current" }));
    expect(await deliverWebhook(data, "user.created")).toBe(200);
    expect(await deliverWebhook(data, "user.created")).toBe(200);
    expect(await findUserByClerkId(db, data.id)).toMatchObject({
      firstName: "Current",
      email: `${data.id}@example.com`,
    });
    expect(lookup).toHaveBeenCalledTimes(3);
  });
});

async function provisionOwner(): Promise<{
  id: string;
  address: string;
  owner: Awaited<ReturnType<typeof signIn>>;
  status: (as: string) => Promise<number>;
  team: string;
  user: NonNullable<Awaited<ReturnType<typeof findUserByClerkId>>>;
  issue: () => ReturnType<typeof createApiToken>;
  keys: readonly [
    Awaited<ReturnType<typeof createApiToken>>,
    Awaited<ReturnType<typeof createApiToken>>,
  ];
}> {
  const id = "user_lifecycle";
  const address = `${id}@example.com`;
  const owner = await signIn({ email: address, clerkUserId: id }, "Test", "Old");
  const status = async (as: string): Promise<number> => (await request("/api/me", { as })).status;
  const setup = await request("/api/onboarding", { as: owner.as, method: "POST" });
  const team = requirePresent(
    (await readReply(setup, OnboardingSchema)).teams[0],
    "initial team",
  ).id;
  const user = requirePresent(await findUserByClerkId(db, id), "owner");
  const issue = (): ReturnType<typeof createApiToken> =>
    createApiToken(db, { userId: user.id, name: "local", expiresAt: null });
  const keys = [await issue(), await issue()] as const;
  return { id, address, owner, status, team, user, issue, keys };
}
describe("account lifecycle", () => {
  it("prevents takeover, expires every key, preserves membership and issues a distinct account after deletion", async () => {
    const { id, address, owner, status, team, user, issue, keys } = await provisionOwner();
    const t = Date.now();
    const rename = { ...profile(id, t), first_name: "Updated", locked: true };
    expect(await deliverWebhook(rename)).toBe(200);
    expect(await status(owner.as)).toBe(200);
    expect(await findUserByClerkId(db, id)).toMatchObject({ firstName: "Updated", locked: true });
    const ban = { ...rename, updated_at: t + 10, banned: true };
    expect(await deliverWebhook(ban)).toBe(200);
    expect(await deliverWebhook(rename)).toBe(200);
    expect(await status(owner.as)).toBe(401);
    await expect(issue()).rejects.toMatchObject({ status: 401 });
    for (const key of keys) expect(await status(`Bearer ${key.token}`)).toBe(401);
    expect(await deliverWebhook({ ...rename, updated_at: t + 20 })).toBe(200);
    expect(await status(owner.as)).toBe(401);
    expect(await status(`Bearer ${keys[0].token}`)).toBe(401);
    const fresh = await issue();
    expect(await status(`Bearer ${fresh.token}`)).toBe(200);
    expect(await deliverWebhook({ id }, "user.deleted", { timestamp: t + 30 })).toBe(200);
    expect(await deliverWebhook({ id }, "user.deleted", { timestamp: t + 31 })).toBe(200);
    expect(await deliverWebhook(profile(id, t + 40))).toBe(200);
    expect(await status(`Bearer ${fresh.token}`)).toBe(401);
    expect(await status(owner.as)).toBe(401);
    expect(await findUserByEmail(db, address)).toBeUndefined();
    expect(await findUserByClerkId(db, id)).toMatchObject({
      deletedAt: t + 30,
      firstName: "Updated",
    });
    expect(await listMembers(db, team)).toEqual([]);
    expect(await db.select().from(teamMembers).where(eq(teamMembers.teamId, team))).toHaveLength(1);
    const other = await userForSession(db, {
      email: address,
      firstName: "New",
      lastName: "",
      clerkUserId: "user_reused",
    });
    expect(other.id).not.toBe(user.id);
    expect(await listMembers(db, team)).toEqual([]);
  });
});

describe("webhook redelivery", () => {
  it("rolls back the account change on revocation failure and asks for redelivery", async () => {
    const user = await userForSession(db, {
      clerkUserId: "user_retry",
      firstName: "Test",
      lastName: "",
      email: "user_retry@example.com",
    });
    await createApiToken(db, { userId: user.id, name: "api", expiresAt: null });
    await query(
      "ALTER TABLE api_tokens ADD CONSTRAINT simulate_failure CHECK (expires_at IS NULL) NOT VALID",
    );
    try {
      expect(await deliverWebhook({ id: "user_retry" }, "user.deleted")).toBe(503);
      expect((await findUserByClerkId(db, "user_retry"))?.deletedAt).toBeNull();
    } finally {
      await query("ALTER TABLE api_tokens DROP CONSTRAINT simulate_failure");
    }
    expect(await deliverWebhook({ id: "user_retry" }, "user.deleted")).toBe(200);
    expect((await listApiTokens(db, user.id))[0]?.expiresAt).toBeGreaterThan(0);
  });
});

describe("daily account comparison", () => {
  it("imports the whole list and soft deletes only after a confirmed absence", async () => {
    const lookup = vi.spyOn(globalThis, "fetch");
    const existing = (await db.select().from(users))
      .filter((u) => u.deletedAt === null || u.deletedAt === 0)
      .map((u) => profile(requirePresent(u.clerkUserId ?? undefined, "Clerk user ID")));
    const account = profile("user_import");
    const compare = (expected: number, results: unknown[]): void => {
      const count = expected + existing.length;
      const page = [...existing, ...results];
      lookup
        .mockResolvedValueOnce(Response.json({ id: instance }))
        .mockResolvedValueOnce(Response.json({ total_count: count }));
      if (count) lookup.mockResolvedValueOnce(Response.json(page));
      if (page.length === count) {
        lookup.mockResolvedValueOnce(Response.json({ total_count: count }));
      }
    };
    const compareDirectory = (): Promise<"complete" | "stopped"> =>
      reconcileUsers(db, "test", instance);
    compare(2, [account]);
    await expect(compareDirectory()).rejects.toThrow();
    expect(await findUserByClerkId(db, account.id)).toBeUndefined();
    compare(1, [account]);
    await compareDirectory();
    expect(await findUserByClerkId(db, account.id)).toMatchObject({ deletedAt: null });
    compare(0, []);
    lookup.mockRejectedValueOnce(new Error("timeout"));
    await expect(compareDirectory()).rejects.toThrow();
    expect(await findUserByClerkId(db, account.id)).toMatchObject({ deletedAt: null });
    compare(2, [account, profile("user_second")]);
    await compareDirectory();
    compare(0, []);
    lookup.mockResolvedValueOnce(missing()).mockResolvedValueOnce(missing());
    expect(await compareDirectory()).toBe("stopped");
    expect((await findUserByClerkId(db, account.id))?.deletedAt).toBeNull();
    compare(1, [profile("user_second")]);
    lookup.mockResolvedValueOnce(missing());
    await compareDirectory();
    expect((await findUserByClerkId(db, account.id))?.deletedAt).toBeGreaterThan(0);
  });
});
