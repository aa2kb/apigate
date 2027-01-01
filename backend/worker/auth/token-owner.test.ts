import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createDb } from "../../db/client";
import { forwardToExistingApp } from "../bridge";
import { syncEvent } from "../services/clerk-users";
import { request, TEST_ORIGIN } from "../test/request";
import { signIn } from "../test/sign-in";
import type { TestUser } from "../test/sign-in";

afterEach(() => vi.restoreAllMocks());

async function read(token: string, paused = false): Promise<number | undefined> {
  const ctx = createExecutionContext();
  const res = await forwardToExistingApp(
    new Request(`${TEST_ORIGIN}/api/me`, {
      headers: { authorization: `Bearer ${token}` },
    }),
    { ...env, CLERK_SECRET_KEY: "test-backend", APIGATE_READ_ONLY: String(paused) },
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return res?.status;
}

async function setup(name: string): Promise<{ owner: TestUser; one: string; two: string }> {
  const owner = await signIn(`${name}@example.com`);
  const { as } = owner;
  expect((await request("/api/onboarding", { method: "POST", as })).status).toBe(200);
  const issue = async (label: string): Promise<string> => {
    const res = await request("/api/me/tokens", { as, method: "POST", json: { name: label } });
    expect(res.status).toBe(201);
    return ((await res.json()) as { token: string }).token;
  };
  return { owner, one: await issue("one"), two: await issue("two") };
}

describe("Personal token owner", () => {
  it.each(["banned", "deleted"])(
    "enforces a %s account locally even if Clerk is offline",
    async (reason) => {
      const { owner, one, two } = await setup(reason);
      const other = await setup(`other-${reason}`);
      const lookup = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
      expect(await read(one)).toBe(200);
      expect(await read(two, true)).toBe(200);
      expect(await read("apt_invalid")).toBe(401);
      const id = owner.clerkUserId;
      const at = Date.now();
      const profile = {
        id,
        updated_at: at,
        primary_email_address_id: "primary",
        banned: true,
        locked: false,
        email_addresses: [{ id: "primary", email_address: owner.email }],
      };
      const db = createDb(env);
      await syncEvent(db, "test-backend", id, profile, reason === "deleted", at);
      expect(await read(one, true)).toBe(401);
      expect(await read(two)).toBe(401);
      expect(await read(other.one)).toBe(200);
      await syncEvent(
        db,
        "test-backend",
        id,
        { ...profile, banned: false, updated_at: at + 1 },
        false,
        at + 1,
      );
      expect(await read(one)).toBe(401);
      expect(await read(two, true)).toBe(401);
      expect(lookup).not.toHaveBeenCalled();
    },
  );

  it("reads the token and owner without updating last use when paused", async () => {
    const { owner, one } = await setup("frozen");
    const lookup = vi.spyOn(globalThis, "fetch");
    expect(await read(one, true)).toBe(200);
    const list = await request("/api/me/tokens", { as: owner.as });
    expect(await list.json()).toMatchObject(Array(2).fill({ lastUsedAt: null, expiresAt: null }));
    expect(lookup).not.toHaveBeenCalled();
  });
});
