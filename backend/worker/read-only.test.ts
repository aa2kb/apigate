import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import hourly from "../crons/hourly";
import { createDb } from "../db/client";
import { users } from "../db/schema";
import consume from "../queues/events";
import { forwardToExistingApp } from "./bridge";
import { ensureFreshToken } from "./gateway/token-manager";
import { getCipher } from "./lib/cipher";
import { findUserByClerkId } from "./services/clerk-users";
import { projections, seal } from "./directory/publisher";
import { directoryKey } from "./directory/snapshot";
import type { Bindings } from "./types";
import { connect, connectedEndpoint, createKey, fill, setupEndpoint } from "./test/endpoint";
import { createFakeOAuthApi } from "./test/fake-oauth-api";
import { request, TEST_ORIGIN } from "./test/request";
import { signIn } from "./test/sign-in";

// Only the handler signatures are needed in workerd, not the build tool.
vi.mock("void", () => ({ defineScheduled: (fn: unknown) => fn, defineQueue: (fn: unknown) => fn }));

async function paused(path: string, method = "GET", as?: string) {
  const ctx = createExecutionContext();
  const req = new Request(TEST_ORIGIN + path, { method, headers: as ? { Authorization: as } : {} });
  const res = await forwardToExistingApp(req, { ...env, APIGATE_READ_ONLY: "true" }, ctx);
  await waitOnExecutionContext(ctx);
  if (!res) throw Error("Unexpected fallthrough");
  return res;
}

function unavailable(res: Response) {
  expect(res.status).toBe(503);
  expect(res.headers.get("Retry-After")).toBe("60");
  expect(res.headers.get("Cache-Control")).toBe("no-store");
}

afterEach(() => vi.restoreAllMocks());

describe("Backend read-only window", () => {
  it("blocks writes, callbacks and direct routers before any effects", async () => {
    for (const [method, path] of [
      ["POST", "/api/teams"], ["PUT", "/api/me/avatar"], ["DELETE", "/api/me/avatar"],
      ["PATCH", "/api/teams/example"], ["POST", "/api/webhooks/test"],
      ["GET", "/tm_example/co_example/api/callback?code=x"], ["HEAD", "/a/b/api/callback"],
      ["GET", "/a/b/api/router/path"],
    ]) unavailable(await paused(path, method));
    expect((await paused("/api/health")).status).toBe(200);
    expect((await paused("/api/me")).status).toBe(401);
    expect((await paused("/api/teams/example/groups/preview", "POST")).status).toBe(401);
  });

  it("lets returning users sign in without syncing claims, timestamps or issuing a new workspace", async () => {
    const owner = await signIn("existing-read@example.com");
    const { createdTeam } = await (await request("/api/onboarding", { method: "POST", as: owner.as })).json() as any;
    const db = createDb(env.HYPERDRIVE);
    await db.update(users).set({ lastSeenAt: null }).where(eq(users.clerkUserId, owner.clerkUserId));
    const before = await findUserByClerkId(db, owner.clerkUserId);
    const changed = await signIn(owner.email, "Changed");
    const me = await paused("/api/me", "GET", changed.as);
    expect(await me.json()).toMatchObject({ user: { firstName: owner.firstName } });
    const repeat = await paused("/api/onboarding", "POST", changed.as);
    expect(await repeat.json()).toMatchObject({ teams: [{ id: createdTeam.id }], createdTeam: null });
    expect(await findUserByClerkId(db, owner.clerkUserId)).toEqual(before);
    const fresh = await signIn("new-read@example.com");
    unavailable(await paused("/api/me", "GET", fresh.as));
    expect(await findUserByClerkId(db, fresh.clerkUserId)).toBeUndefined();
    expect((await request("/api/me", { as: fresh.as })).status).toBe(200);
    unavailable(await paused("/api/onboarding", "POST", fresh.as));
    expect(await (await paused("/api/me", "GET", fresh.as)).json()).toMatchObject({ teams: [] });
    expect((await request("/api/onboarding", { method: "POST", as: fresh.as })).status).toBe(200);
  });

  it("accepts existing API tokens without updating last use", async () => {
    const { as } = await signIn("readonly-cli@example.com");
    const res = await request("/api/me/tokens", { as, method: "POST", json: { name: "test" } });
    expect(res.status).toBe(201);
    const { token } = await res.json() as { token: string };
    const list = await paused("/api/me/tokens", "GET", "Bearer " + token);
    expect(await list.json()).toMatchObject([{ name: "test", lastUsedAt: null }]);
    expect((await paused("/api/me", "GET", "Bearer apt_invalid")).status).toBe(401);
  });

  it("skips maintenance and defers any in-flight deliveries without acknowledging them", async () => {
    const locked = { APIGATE_READ_ONLY: "true" } as never;
    await hourly({} as never, locked, {} as never);
    const retry = vi.fn(), ack = vi.fn();
    await consume({ messages: [{ retry, ack }, { retry, ack }] } as never, locked);
    expect(retry).toHaveBeenCalledTimes(2);
    expect(retry).toHaveBeenCalledWith({ delaySeconds: 300 });
    expect(ack).not.toHaveBeenCalled();
  });

  it("forwards the legacy gateway through KV and queues usage instead of writing to the database", async () => {
    const upstream = createFakeOAuthApi();
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => upstream.handle(input as RequestInfo, init));
    const { team, integration, owner } = await connectedEndpoint("legacy-read@example.com");
    const { key } = await createKey({ owner, team }, integration.id);
    const url = TEST_ORIGIN + "/" + team.id + "/" + integration.id + "/api/router/me";
    const backend = env as unknown as Bindings;
    const address = await directoryKey("legacy:" + team.id);
    const snapshot = (await projections(backend)).records.get(address)!;
    const row = await seal(backend, address, snapshot);
    const send = vi.fn(async () => {});
    const frozen = {
      ...env, APIGATE_READ_ONLY: "true", QUEUE_EVENTS: { send },
      GATEWAY_KV: { get: async (k: string) => k === address ? row : null },
    };
    const ctx = createExecutionContext();
    const call = (token: string) => forwardToExistingApp(new Request(url, {
      method: "POST", headers: { authorization: "Bearer " + token },
    }), frozen, ctx);
    expect((await call("invalid"))?.status).toBe(401);
    expect((await call(key))?.status).toBe(200);
    await waitOnExecutionContext(ctx);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ kind: "activity" }));
  });

  it("uses an unexpired provider token without ever spending a refresh token", async () => {
    const upstream = createFakeOAuthApi();
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => upstream.handle(input as RequestInfo, init));
    const ctx = await setupEndpoint("paused-oauth@example.com");
    await fill(ctx);
    await connect(ctx);
    const deps = { db: createDb(env.HYPERDRIVE), cipher: await getCipher(env as never), publicUrl: TEST_ORIGIN, readOnly: true };
    const run = (force: boolean) => ensureFreshToken(deps, ctx.connection.id, { source: "cron" }, 86_400_000, force);
    expect(await run(false)).toMatchObject({ ok: true, refreshed: false });
    expect(await run(true)).toMatchObject({ ok: false, code: "refresh_failed" });
    expect(upstream.state.refreshCalls).toBe(0);
  });
});
