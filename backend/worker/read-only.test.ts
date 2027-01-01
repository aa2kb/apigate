import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { eq, getTableName, isTable, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import hourly from "../crons/hourly";
import { createDb } from "../db/client";
import * as schema from "../db/schema";
import { users } from "../db/schema";
import consume from "../queues/events";
import { createApp } from "./app";
import { forwardToExistingApp } from "./bridge";
import { projections, seal } from "./directory/publisher";
import { directoryKey } from "./directory/snapshot";
import { ensureFreshToken } from "./gateway/token-manager";
import { getCipher } from "./lib/cipher";
import { empty } from "./schemas-identity";
import { findUserByClerkId } from "./services/clerk-users";
import { connect, connectedEndpoint, createKey, fill, setupEndpoint } from "./test/endpoint";
import { createFakeOAuthApi } from "./test/fake-oauth-api";
import { request, TEST_ORIGIN } from "./test/request";
import { signIn } from "./test/sign-in";
import type { Bindings } from "./types";

// Only the handler signatures are needed in workerd, not the build tool.
vi.mock("void", () => ({ defineScheduled: (fn: unknown) => fn, defineQueue: (fn: unknown) => fn }));

async function paused(path: string, method = "GET", as?: string) {
  const ctx = createExecutionContext();
  const req = new Request(TEST_ORIGIN + path, { method, headers: as ? { Authorization: as } : {} });
  const res = await forwardToExistingApp(req, { ...env, APIGATE_READ_ONLY: "true" }, ctx);
  await waitOnExecutionContext(ctx);
  if (!res) throw new Error("Unexpected fallthrough");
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
      ["POST", "/api/teams"],
      ["PUT", "/api/me/avatar"],
      ["DELETE", "/api/me/avatar"],
      ["PATCH", "/api/teams/example"],
      ["POST", "/api/webhooks/test"],
      ["GET", "/tm_example/co_example/api/callback?code=x"],
      ["HEAD", "/a/b/api/callback"],
      ["GET", "/a/b/api/router/path"],
    ] as [string, string][]) {
      unavailable(await paused(path, method));
    }
    expect((await paused("/api/health")).status).toBe(200);
    expect((await paused("/api/me")).status).toBe(401);
    expect((await paused("/api/teams/example/groups/preview", "POST")).status).toBe(401);
  });

  it("lets returning users sign in without syncing claims, timestamps or issuing a new workspace", async () => {
    const owner = await signIn("existing-read@example.com");
    const { createdTeam } = (await (
      await request("/api/onboarding", { method: "POST", as: owner.as })
    ).json()) as any;
    const db = createDb(env);
    await db
      .update(users)
      .set({ lastSeenAt: null })
      .where(eq(users.clerkUserId, owner.clerkUserId));
    const before = await findUserByClerkId(db, owner.clerkUserId);
    const changed = await signIn(owner.email, "Changed");
    const me = await paused("/api/me", "GET", changed.as);
    expect(await me.json()).toMatchObject({ user: { firstName: owner.firstName } });
    const repeat = await paused("/api/onboarding", "POST", changed.as);
    expect(await repeat.json()).toMatchObject({
      teams: [{ id: createdTeam.id }],
      createdTeam: null,
    });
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
    const { token } = (await res.json()) as { token: string };
    const list = await paused("/api/me/tokens", "GET", `Bearer ${token}`);
    expect(await list.json()).toMatchObject([{ name: "test", lastUsedAt: null }]);
    expect((await paused("/api/me", "GET", "Bearer apt_invalid")).status).toBe(401);
  });

  it("skips maintenance and defers any in-flight deliveries without acknowledging them", async () => {
    const locked = { APIGATE_READ_ONLY: "true" } as never;
    await hourly({} as never, locked, {} as never);
    const retry = vi.fn();
    const ack = vi.fn();
    await consume(
      {
        messages: [
          { retry, ack },
          { retry, ack },
        ],
      } as never,
      locked,
    );
    expect(retry).toHaveBeenCalledTimes(2);
    expect(retry).toHaveBeenCalledWith({ delaySeconds: 300 });
    expect(ack).not.toHaveBeenCalled();
  });

  it("forwards the legacy gateway through KV and queues usage instead of writing to the database", async () => {
    const upstream = createFakeOAuthApi();
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => upstream.handle(input, init));
    const { team, integration, owner } = await connectedEndpoint("legacy-read@example.com");
    const { key } = await createKey({ owner, team }, integration.id);
    const url = `${TEST_ORIGIN}/${team.id}/${integration.id}/api/router/me`;
    const backend = env as unknown as Bindings;
    const address = await directoryKey(`legacy:${team.id}`);
    const snapshot = (await projections(backend)).records.get(address)!;
    const row = await seal(backend, address, snapshot);
    const send = vi.fn(async () => {});
    const frozen = {
      ...env,
      APIGATE_READ_ONLY: "true",
      QUEUE_EVENTS: { send },
      GATEWAY_KV: { get: async (k: string) => (k === address ? row : null) },
    };
    const ctx = createExecutionContext();
    const call = (token: string) =>
      forwardToExistingApp(
        new Request(url, {
          method: "POST",
          headers: { authorization: `Bearer ${token}` },
        }),
        frozen,
        ctx,
      );
    expect((await call("invalid"))?.status).toBe(401);
    expect((await call(key))?.status).toBe(200);
    await waitOnExecutionContext(ctx);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ kind: "activity" }));
  });

  it("uses an unexpired provider token without ever spending a refresh token", async () => {
    const upstream = createFakeOAuthApi();
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => upstream.handle(input, init));
    const ctx = await setupEndpoint("paused-oauth@example.com");
    await fill(ctx);
    await connect(ctx);
    const deps = {
      db: createDb({ ...env, APIGATE_READ_ONLY: "true" }),
      cipher: await getCipher(env as never),
      publicUrl: TEST_ORIGIN,
      readOnly: true,
    };
    const run = (force: boolean) =>
      ensureFreshToken(deps, ctx.connection.id, { source: "cron" }, 86_400_000, force);
    expect(await run(false)).toMatchObject({ ok: true, refreshed: false });
    expect(await run(true)).toMatchObject({ ok: false, code: "refresh_failed" });
    expect(upstream.state.refreshCalls).toBe(0);
  });
});

/** Read all columns, including activity and token timestamps. Row order is not significant. */
async function snapshot() {
  const db = createDb(env);
  const tables = Object.values(schema).filter(isTable);
  expect(tables).toHaveLength(26);
  const rows: Record<string, string[]> = {};
  for (const table of tables) {
    rows[getTableName(table)] = (await db.select().from(table))
      .map((row) => JSON.stringify(row))
      .sort();
  }
  return rows;
}

it("serves every GET, returning onboarding and previews without changing any table", async () => {
  const upstream = createFakeOAuthApi();
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => upstream.handle(input, init));
  const { owner, team, integration, connection, ebase } =
    await connectedEndpoint("read-routes@example.com");
  const { as } = owner;
  const { key } = await createKey({ owner, team }, integration.id);
  const base = `/api/teams/${team.id}`;
  const image = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9]);
  const avatar = (await (
    await request("/api/me/avatar", { method: "PUT", as, body: image })
  ).json()) as { imageUrl: string };
  const svg = new TextEncoder().encode(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 64"><path fill="#fff" d="M0 0H240V64H0Z"/></svg>',
  );
  const logo = (await (
    await request(`${base}/branding/logo`, { method: "PUT", as, body: svg })
  ).json()) as { logoUrl: string };
  const db = createDb(env);
  const [brand] = await db
    .select()
    .from(schema.teamBranding)
    .where(eq(schema.teamBranding.teamId, team.id));
  const frozen = { ...env, APIGATE_READ_ONLY: "true" } as unknown as Bindings;
  const address = await directoryKey(`legacy:${team.id}`);
  const record = (await projections(frozen)).records.get(address)!;
  const sealed = await seal(frozen, address, record);
  const send = vi.fn(async () => {});
  const bindings = {
    ...frozen,
    QUEUE_EVENTS: { send },
    GATEWAY_KV: { get: async (k: string) => (k === address ? sealed : null) },
  } as unknown as Bindings;
  const app = createApp();
  const profileId = `usr_${"1".repeat(64)}`;
  await db.insert(schema.userRequests).values({
    teamId: team.id,
    profileId,
    requestId: "request12345",
    endpointId: integration.id,
    gatewayId: record.gatewayId,
    at: Date.now(),
    route: "GET /me",
    status: 200,
    ms: 1,
  });
  const cipher = await getCipher(env as never);
  await db.insert(schema.profileFields).values({
    teamId: team.id,
    profileId,
    endpointId: integration.id,
    field: "id",
    source: "test",
    at: Date.now(),
    valueEnc: await cipher.encrypt(
      JSON.stringify({ value: "sample", namespace: "demo", kind: "user" }),
    ),
  });
  const before = await snapshot();
  const paths = new Set(
    app.routes
      .filter(
        (r) => (r.method === "GET" || r.method === "ALL") && r.path !== "*" && r.path !== "/*",
      )
      .map((r) => r.path),
  );
  const aliases: Record<string, string> = {
    "/api/avatars/:userId/:file": avatar.imageUrl,
    "/api/logos/:file": logo.logoUrl,
    "/api/branding/:brandId": `/api/branding/${brand!.publicId}`,
  };
  const values: Record<string, string> = {
    teamId: team.id,
    connectionId: connection.id,
    integrationId: integration.id,
    profileId,
  };
  async function visit(path: string, expected: number, post?: object) {
    const ctx = createExecutionContext();
    const res = await app.fetch(
      new Request(TEST_ORIGIN + path, {
        method: post ? "POST" : "GET",
        headers: {
          authorization: path.includes("/api/router") ? `Bearer ${key}` : as,
          "content-type": "application/json",
        },
        body: post ? JSON.stringify(post) : null,
      }),
      bindings,
      ctx,
    );
    await waitOnExecutionContext(ctx);
    expect.soft(res.status, path).toBe(expected);
    if (expected === 503) expect(res.headers.get("Retry-After")).toBe("60");
  }
  for (const pattern of paths) {
    let path =
      aliases[pattern] ||
      pattern
        .replaceAll(/:(\w+)/g, (_, id) => {
          if (!values[id]) throw new Error(`Missing read fixture for ${pattern}`);
          return values[id];
        })
        .replace("*", "me");
    if (path.endsWith("/sharing")) path += `?kind=gateways&ids=gw_${team.id.slice(3)}`;
    if (path.endsWith("/slug-check")) path += "?slug=sample-read";
    const blocked = path.endsWith("/api/callback") || path.startsWith("/in_");
    const missing = path.startsWith("/docs");
    await visit(path, blocked ? 503 : missing ? 404 : path === "/api/docs" ? 301 : 200);
  }
  expect(paths.size).toBeGreaterThan(40);
  expect(send).toHaveBeenCalledTimes(2);
  await visit(`${base}/users?q=sample`, 200);
  await visit("/api/onboarding", 200, {});
  await visit(`${base}/groups/preview`, 200, { pattern: "/items/{id}" });
  await visit(`${base}/groups/suggest`, 200, { samples: ["/items/1", "/items/2", "/items/3"] });
  await visit(`${ebase}/identity/preview`, 200, { rule: empty });
  await visit(`${ebase}/transform-preview`, 200, { direction: "request" });
  expect(await snapshot()).toEqual(before);
  console.log("Checked", paths.size, "GET paths, five POSTs and 26 unchanged tables");
}, 30_000);

it("refuses mutating SQL even when issued through a read handler", async () => {
  const guarded = createDb({ ...env, APIGATE_READ_ONLY: "true" });
  const before = await snapshot();
  for (const text of [
    "insert into gateway_receipts(id,received) values ('unsafe',1)",
    "update users set email='write@example.com'",
    "delete from gateway_receipts",
    "create table unexpected(id int)",
    "drop table gateway_receipts",
    "alter table users add column unwanted text",
    "select 1; delete from users",
    "with rows as (select 1) delete from users",
  ]) {
    await expect(async () => await guarded.execute(sql.raw(text))).rejects.toThrow();
  }

  await expect(guarded.transaction(async (tx) => tx.delete(users))).rejects.toThrow();
  const check = await guarded.execute(sql`select current_setting('transaction_read_only') as mode`);
  expect(check.rows[0]!.mode).toBe("on");
  expect(await snapshot()).toEqual(before);
});
