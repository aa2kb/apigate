import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forwardToExistingApp } from "../bridge";
import { request, TEST_ORIGIN } from "../test/request";
import { signIn } from "../test/sign-in";

afterEach(() => vi.restoreAllMocks());

async function read(token: string, paused = false) {
  const ctx = createExecutionContext();
  const res = await forwardToExistingApp(new Request(TEST_ORIGIN + "/api/me", {
    headers: { authorization: "Bearer " + token },
  }), { ...env, CLERK_SECRET_KEY: "test-backend", APIGATE_READ_ONLY: String(paused) }, ctx);
  await waitOnExecutionContext(ctx);
  return res?.status;
}

async function setup(name: string) {
  const owner = await signIn(name + "@example.com");
  const { as } = owner;
  const me = async () => (await request("/api/me", { as })).json();
  expect((await request("/api/onboarding", { method: "POST", as })).status).toBe(200);
  const issue = async (label: string) => {
    const res = await request("/api/me/tokens", { as, method: "POST", json: { name: label } });
    expect(res.status).toBe(201);
    return (await res.json() as { token: string }).token;
  };
  return { owner, me, one: await issue("one"), two: await issue("two") };
}

describe("Personal token owner", () => {
  it.each(["deleted", "banned"])("denies a %s owner and expires sibling tokens without changing the account", async (reason) => {
    const { owner, me, one, two } = await setup(reason);
    const before = await me();
    const other = await setup("different-" + reason);
    const lookup = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(reason === "deleted"
      ? Response.json({ errors: [{ code: "resource_not_found" }] }, { status: 404 })
      : Response.json({ id: owner.clerkUserId, banned: true }));
    expect(await read(one)).toBe(401);
    expect(lookup).toHaveBeenCalledWith("https://api.clerk.com/v1/users/" + owner.clerkUserId,
      expect.objectContaining({ headers: { Authorization: "Bearer test-backend" }, redirect: "manual" }));
    lookup.mockRejectedValue(new Error("offline"));
    expect(await read(two)).toBe(401);
    expect(await read(one)).toBe(401);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(await read(other.one)).toBe(200);
    expect(await me()).toMatchObject(before as object);
    const replacement = await signIn(owner.email, "New", "User", "user_replacement");
    expect((await request("/api/me", { as: replacement.as })).status).toBe(409);
  });

  it("ignores outages, ambiguous replies and unknown tokens, and retries at the next use", async () => {
    const { owner, one } = await setup("outage");
    const lookup = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("timeout"));
    expect(await read("apt_invalid")).toBe(401);
    expect(lookup).not.toHaveBeenCalled();
    expect(await read(one)).toBe(200);
    for (const status of [401, 404, 429, 503]) {
      lookup.mockResolvedValueOnce(new Response("unavailable", { status }));
      expect(await read(one)).toBe(200);
    }
    lookup.mockResolvedValueOnce(Response.json({ id: "user_else", banned: true }));
    expect(await read(one)).toBe(200);
    lookup.mockResolvedValueOnce(Response.json({ id: owner.clerkUserId, banned: false }));
    expect(await read(one)).toBe(200);
    lookup.mockResolvedValueOnce(Response.json({ id: owner.clerkUserId, banned: true }));
    expect(await read(one)).toBe(401);
  });

  it("checks while read-only without changing token rows", async () => {
    const { owner, one } = await setup("frozen");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ id: owner.clerkUserId, banned: true }));
    expect(await read(one, true)).toBe(401);
    const list = await request("/api/me/tokens", { as: owner.as });
    expect(await list.json()).toMatchObject(Array(2).fill({ lastUsedAt: null, expiresAt: null }));
  });
});
