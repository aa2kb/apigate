import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";

import hourly from "../../crons/hourly";
import { createDb } from "../../db/client";
import * as schema from "../../db/schema";
import consume from "../../queues/events";
import { CreatedApiTokenSchema } from "../schemas-account";
import { findUserByClerkId } from "../services/clerk-users";
import { expectUnavailable, requestPaused } from "../test/paused-service";
import { readReply } from "../test/read-reply";
import { replyShapes } from "../test/reply-shapes";
import { request } from "../test/request";
import { signIn } from "../test/sign-in";

// Only the handler signatures are needed in workerd, not the build tool.
vi.mock("void", () => ({ defineScheduled: (fn: unknown) => fn, defineQueue: (fn: unknown) => fn }));

it.each([
  ["POST", "/api/teams"],
  ["PUT", "/api/me/avatar"],
  ["DELETE", "/api/me/avatar"],
  ["PATCH", "/api/teams/example"],
  ["POST", "/api/webhooks/test"],
  ["GET", "/tm_example/co_example/api/callback?code=x"],
  ["HEAD", "/a/b/api/callback"],
  ["GET", "/a/b/api/router/path"],
])("blocks %s %s before any effects", async (method, path) => {
  const answer = await requestPaused(path, method);
  expect(answer.ok).toBe(false);
  expectUnavailable(answer);
});

it("keeps reads and previews available", async () => {
  expect((await requestPaused("/api/health")).status).toBe(200);
  expect((await requestPaused("/api/me")).status).toBe(401);
  expect((await requestPaused("/api/teams/example/groups/preview", "POST")).status).toBe(401);
});

it("lets returning users sign in without syncing claims or timestamps", async () => {
  const owner = await signIn("existing-read@example.com");
  const result = await request("/api/onboarding", { method: "POST", as: owner.as });
  const { createdTeam } = await readReply(result, replyShapes.onboarding);
  const db = createDb(env);
  await db
    .update(schema.users)
    .set({ lastSeenAt: null })
    .where(eq(schema.users.clerkUserId, owner.clerkUserId));
  const before = await findUserByClerkId(db, owner.clerkUserId);
  const changed = await signIn(owner.email, "Changed");
  const me = await requestPaused("/api/me", "GET", changed.as);
  expect(await me.json()).toMatchObject({ user: { firstName: owner.firstName } });
  const repeat = await requestPaused("/api/onboarding", "POST", changed.as);
  expect(await repeat.json()).toMatchObject({ teams: [{ id: createdTeam.id }], createdTeam: null });
  expect(await findUserByClerkId(db, owner.clerkUserId)).toEqual(before);
});

it("gives new users no account or workspace until writes resume", async () => {
  const db = createDb(env);
  const fresh = await signIn("new-read@example.com");
  expectUnavailable(await requestPaused("/api/me", "GET", fresh.as));
  expect(await findUserByClerkId(db, fresh.clerkUserId)).toBeUndefined();
  expect((await request("/api/me", { as: fresh.as })).status).toBe(200);
  expectUnavailable(await requestPaused("/api/onboarding", "POST", fresh.as));
  const me = await requestPaused("/api/me", "GET", fresh.as);
  expect(await me.json()).toMatchObject({ teams: [] });
  expect((await request("/api/onboarding", { method: "POST", as: fresh.as })).status).toBe(200);
});

it("accepts existing API tokens without updating last use", async () => {
  const { as } = await signIn("readonly-cli@example.com");
  const res = await request("/api/me/tokens", { as, method: "POST", json: { name: "test" } });
  expect(res.status).toBe(201);
  const { token } = await readReply(res, CreatedApiTokenSchema);
  const list = await requestPaused("/api/me/tokens", "GET", `Bearer ${token}`);
  expect(await list.json()).toMatchObject([{ name: "test", lastUsedAt: null }]);
  expect((await requestPaused("/api/me", "GET", "Bearer apt_invalid")).status).toBe(401);
});

it("skips maintenance and defers in-flight deliveries without acknowledging them", async () => {
  const locked = { APIGATE_READ_ONLY: "true" } as never;
  await hourly({} as never, locked, {} as never);
  const retry = vi.fn();
  const ack = vi.fn();
  const message = { retry, ack };
  await consume({ messages: [message, message] } as never, locked);
  expect(retry).toHaveBeenCalledTimes(2);
  expect(retry).toHaveBeenCalledWith({ delaySeconds: 300 });
  expect(ack).not.toHaveBeenCalled();
});
