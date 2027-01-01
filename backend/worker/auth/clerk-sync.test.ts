import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createDb } from "../../db/client";
import { teamMembers, users } from "../../db/schema";
import { forwardToExistingApp } from "../bridge";
import { createApiToken, listApiTokens } from "../services/api-tokens";
import { findUserByClerkId, reconcileUsers, userForSession } from "../services/clerk-users";
import { listMembers } from "../services/members";
import { findUserByEmail } from "../services/users";
import { query } from "../test/postgres";
import { request } from "../test/request";
import { signIn } from "../test/sign-in";

const db = createDb(env);
const instance = "ins_test";
const origin = "https://app.example.test";
const bytes = crypto.getRandomValues(new Uint8Array(32));
const base64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
const signingSecret = `whsec_${base64(bytes)}`;
const encoder = new TextEncoder();
const missing = () => Response.json({ errors: [{ code: "resource_not_found" }] }, { status: 404 });
function profile(id: string, at = Date.now()) {
  return {
    id,
    updated_at: at,
    banned: false,
    locked: false,
    first_name: "First",
    last_name: "Last",
    primary_email_address_id: "primary",
    email_addresses: [
      { id: "unused", email_address: "wrong@example.com" },
      { id: "primary", email_address: `${id}@example.com`, verification: { status: "verified" } },
    ],
  };
}

async function send<T extends { id: string }>(
  data: T,
  type = "user.updated",
  options: {
    timestamp?: number;
    age?: number;
    tamper?: boolean;
    wrong?: boolean;
    secret?: string;
    pause?: boolean;
    size?: number;
  } = {},
): Promise<number | undefined> {
  const id = `msg_${crypto.randomUUID()}`;
  const time = Math.floor(Date.now() / 1000) - (options.age ?? 0);
  const body = JSON.stringify({
    type,
    instance_id: options.wrong ? "ins_other" : instance,
    timestamp: options.timestamp ?? Date.now(),
    data,
    padding: " ".repeat(options.size ?? 0),
  });
  const key = await crypto.subtle.importKey(
    "raw",
    bytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`${id}.${time}.${body}`));
  const ctx = createExecutionContext();
  const response = await forwardToExistingApp(
    new Request(`${origin}/api/webhooks/clerk`, {
      method: "POST",
      headers: {
        "svix-id": id,
        "svix-timestamp": String(time),
        "svix-signature": `v1,${base64(new Uint8Array(mac))}`,
      },
      body: options.tamper ? `${body} ` : body,
    }),
    {
      ...env,
      APP_URL: origin,
      CLERK_WEBHOOK_SIGNING_SECRET: options.secret ?? signingSecret,
      CLERK_INSTANCE_ID: instance,
      CLERK_SECRET_KEY: "test-only",
      APIGATE_READ_ONLY: String(Boolean(options.pause)),
    },
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response?.status;
}
afterEach(() => vi.restoreAllMocks());

describe("signed Clerk updates", () => {
  it("rejects forged, stale, oversized, misdirected or unconfigured delivery before lookup", async () => {
    const lookup = vi.spyOn(globalThis, "fetch");
    const data = profile("user_invalid");
    for (const options of [{ tamper: true }, { age: 301 }, { wrong: true }]) {
      expect(await send(data, undefined, options)).toBe(400);
    }
    expect(await send(data, undefined, { size: 262_145 })).toBe(413);
    expect(await send(data, undefined, { secret: "" })).toBe(503);
    expect(await send(data, undefined, { pause: true })).toBe(503);
    expect(lookup).not.toHaveBeenCalled();
    expect(await findUserByClerkId(db, data.id)).toBeUndefined();
  });

  it("uses a runtime-valid request and refuses to follow directory redirects", async () => {
    const lookup = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.redirect("https://other.example/"));
    const data = profile("user_redirect");
    expect(await send(data, "user.created")).toBe(503);
    expect(lookup).toHaveBeenCalledTimes(1);
    const req = lookup.mock.calls[0]![0] as Request;
    expect(req.url).toBe(`https://api.clerk.com/v1/users/${data.id}`);
    expect(req.redirect).toBe("manual");
    expect(await findUserByClerkId(db, data.id)).toBeUndefined();
  });

  it("checks an unknown account with Clerk first and never invents one for a sample", async () => {
    const data = profile("user_sample");
    const lookup = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(missing());
    expect(await send(data, "user.created")).toBe(200);
    expect(await findUserByClerkId(db, data.id)).toBeUndefined();
    lookup.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await send(data)).toBe(503);
    lookup.mockResolvedValueOnce(Response.json({ ...data, first_name: "Current" }));
    expect(await send(data, "user.created")).toBe(200);
    expect(await send(data, "user.created")).toBe(200);
    expect(await findUserByClerkId(db, data.id)).toMatchObject({
      firstName: "Current",
      email: `${data.id}@example.com`,
    });
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it("prevents takeover, expires every key, preserves membership and issues a distinct account after deletion", async () => {
    const id = "user_lifecycle";
    const address = `${id}@example.com`;
    const owner = await signIn(address, "Test", "Old", id);
    const status = async (as: string): Promise<number> => (await request("/api/me", { as })).status;
    const setup = await request("/api/onboarding", { as: owner.as, method: "POST" });
    const team = ((await setup.json()) as { teams: { id: string }[] }).teams[0]!.id;
    const user = (await findUserByClerkId(db, id))!;
    const issue = () => createApiToken(db, { userId: user.id, name: "local", expiresAt: null });
    const keys = [await issue(), await issue()];
    const t = Date.now();
    const rename = { ...profile(id, t), first_name: "Updated", locked: true };
    expect(await send(rename)).toBe(200);
    expect(await status(owner.as)).toBe(200);
    expect(await findUserByClerkId(db, id)).toMatchObject({ firstName: "Updated", locked: true });
    const ban = { ...rename, updated_at: t + 10, banned: true };
    expect(await send(ban)).toBe(200);
    expect(await send(rename)).toBe(200);
    expect(await status(owner.as)).toBe(401);
    await expect(issue()).rejects.toMatchObject({ status: 401 });
    for (const key of keys) expect(await status(`Bearer ${key.token}`)).toBe(401);
    expect(await send({ ...rename, updated_at: t + 20 })).toBe(200);
    expect(await status(owner.as)).toBe(401);
    expect(await status(`Bearer ${keys[0]!.token}`)).toBe(401);
    const fresh = await issue();
    expect(await status(`Bearer ${fresh.token}`)).toBe(200);
    expect(await send({ id }, "user.deleted", { timestamp: t + 30 })).toBe(200);
    expect(await send({ id }, "user.deleted", { timestamp: t + 31 })).toBe(200);
    expect(await send(profile(id, t + 40))).toBe(200);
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
      expect(await send({ id: "user_retry" }, "user.deleted")).toBe(503);
      expect((await findUserByClerkId(db, "user_retry"))?.deletedAt).toBeNull();
    } finally {
      await query("ALTER TABLE api_tokens DROP CONSTRAINT simulate_failure");
    }
    expect(await send({ id: "user_retry" }, "user.deleted")).toBe(200);
    expect((await listApiTokens(db, user.id))[0]!.expiresAt).toBeGreaterThan(0);
  });
});

describe("daily account comparison", () => {
  it("imports the whole list and soft deletes only after a confirmed absence", async () => {
    const lookup = vi.spyOn(globalThis, "fetch");
    const existing = (await db.select().from(users))
      .filter((u) => !u.deletedAt)
      .map((u) => profile(u.clerkUserId!));
    const account = profile("user_import");
    const compare = (count: number, page: unknown[]): void => {
      count += existing.length;
      page = [...existing, ...page];
      lookup
        .mockResolvedValueOnce(Response.json({ id: instance }))
        .mockResolvedValueOnce(Response.json({ total_count: count }));
      if (count) lookup.mockResolvedValueOnce(Response.json(page));
      if (page.length === count) {
        lookup.mockResolvedValueOnce(Response.json({ total_count: count }));
      }
    };
    const run = (): Promise<"complete" | "stopped"> => reconcileUsers(db, "test", instance);
    compare(2, [account]);
    await expect(run()).rejects.toThrow();
    expect(await findUserByClerkId(db, account.id)).toBeUndefined();
    compare(1, [account]);
    await run();
    expect(await findUserByClerkId(db, account.id)).toMatchObject({ deletedAt: null });
    compare(0, []);
    lookup.mockRejectedValueOnce(new Error("timeout"));
    await expect(run()).rejects.toThrow();
    expect(await findUserByClerkId(db, account.id)).toMatchObject({ deletedAt: null });
    compare(2, [account, profile("user_second")]);
    await run();
    compare(0, []);
    lookup.mockResolvedValueOnce(missing()).mockResolvedValueOnce(missing());
    expect(await run()).toBe("stopped");
    expect((await findUserByClerkId(db, account.id))?.deletedAt).toBeNull();
    compare(1, [profile("user_second")]);
    lookup.mockResolvedValueOnce(missing());
    await run();
    expect((await findUserByClerkId(db, account.id))?.deletedAt).toBeGreaterThan(0);
  });
});
