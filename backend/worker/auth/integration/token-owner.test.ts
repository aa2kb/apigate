import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createDb } from "../../../db/client";
import { forwardToExistingApp } from "../../bridge";
import { syncEvent } from "../../services/clerk-users";
import { readReply } from "../../test/read-reply";
import { replyShapes } from "../../test/reply-shapes";
import { request, TEST_ORIGIN } from "../../test/request";
import { signIn } from "../../test/sign-in";
import type { TestUser } from "../../test/sign-in";

afterEach(() => vi.restoreAllMocks());

async function tokenStatus(
  token: string,
  mode: "paused" | "active" = "active",
): Promise<number | undefined> {
  const ctx = createExecutionContext();
  const res = await forwardToExistingApp(
    new Request(`${TEST_ORIGIN}/api/me`, {
      headers: { authorization: `Bearer ${token}` },
    }),
    { ...env, CLERK_SECRET_KEY: "test-backend", APIGATE_READ_ONLY: String(mode === "paused") },
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return res?.status;
}

async function issueTokens(name: string): Promise<{ owner: TestUser; one: string; two: string }> {
  const owner = await signIn(`${name}@example.com`);
  const { as } = owner;
  expect((await request("/api/onboarding", { method: "POST", as })).status).toBe(200);
  const issue = async (label: string): Promise<string> => {
    const res = await request("/api/me/tokens", { as, method: "POST", json: { name: label } });
    expect(res.status).toBe(201);
    return (await readReply(res, replyShapes.token)).token;
  };
  return { owner, one: await issue("one"), two: await issue("two") };
}

async function expectInitialAccess(one: string, two: string): Promise<void> {
  expect(await tokenStatus(one)).toBe(200);
  expect(await tokenStatus(two, "paused")).toBe(200);
  expect(await tokenStatus("apt_invalid")).toBe(401);
}

describe("Personal token owner", () => {
  it.each(["banned", "deleted"])(
    "enforces a %s account locally even if Clerk is offline",
    async (reason) => {
      const { owner, one, two } = await issueTokens(reason);
      const other = await issueTokens(`other-${reason}`);
      const lookup = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
      await expectInitialAccess(one, two);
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
      await syncEvent(db, "test-backend", {
        id,
        data: profile,
        deleted: reason === "deleted",
        timestamp: at,
      });
      expect(await tokenStatus(one, "paused")).toBe(401);
      expect(await tokenStatus(two)).toBe(401);
      expect(await tokenStatus(other.one)).toBe(200);
      await syncEvent(db, "test-backend", {
        id,
        data: { ...profile, banned: false, updated_at: at + 1 },
        deleted: false,
        timestamp: at + 1,
      });
      expect(await tokenStatus(one)).toBe(401);
      expect(await tokenStatus(two, "paused")).toBe(401);
      expect(lookup).not.toHaveBeenCalled();
    },
  );

  it("reads the token and owner without updating last use when paused", async () => {
    const { owner, one } = await issueTokens("frozen");
    const lookup = vi.spyOn(globalThis, "fetch");
    expect(await tokenStatus(one, "paused")).toBe(200);
    const list = await request("/api/me/tokens", { as: owner.as });
    expect(await list.json()).toMatchObject(
      Array.from({ length: 2 }, () => ({ lastUsedAt: null, expiresAt: null })),
    );
    expect(lookup).not.toHaveBeenCalled();
  });
});
