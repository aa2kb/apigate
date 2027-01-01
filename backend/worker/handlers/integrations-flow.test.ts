import { env } from "cloudflare:workers";
import { describe, expect, it as bare, vi } from "vitest";
import { z } from "zod";

import { ConnectionRecordSchema, GatewayKeySchema, SignInStatusSchema } from "../schemas";
import { ActivityPageSchema } from "../schemas-activity";
import { TeamDomainsSchema } from "../schemas-domains";
import {
  addEndpoint,
  authorize,
  connect,
  connectedEndpoint,
  createKey,
  fill,
  setupEndpoint,
} from "../test/endpoint";
import type { Endpoint } from "../test/endpoint";
import { ACME } from "../test/fake-oauth-api";
import { fakeProvider } from "../test/fake-provider";
import { query } from "../test/postgres";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { uniqueEmail } from "../test/unique-email";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const json = (res: Response): Promise<unknown> => res.json();
const connection = async (ctx: Endpoint) =>
  readReply(await request(`${ctx.base}/status`, { as: ctx.owner.as }), SignInStatusSchema);
const setup = (): Promise<Endpoint> => setupEndpoint(uniqueEmail("int"));
const details = async (ctx: Endpoint) =>
  readReply(await request(ctx.base, { as: ctx.owner.as }), ConnectionRecordSchema);
const sectionReply = z.record(z.string(), z.unknown());

/** Activity of the setup's team, optionally for one integration. */
async function activity(ctx: Endpoint, query = "") {
  const path = `/api/teams/${ctx.team.id}/activity${query}`;
  return readReply(await request(path, { as: ctx.owner.as }), ActivityPageSchema);
}

describe("connections", () => {
  it("creates a connection with its callback URL", async () => {
    const { team, connection } = await setup();
    expect(connection).toMatchObject({
      provider: "oauth2",
      name: "EMEA prod",
      status: "draft",
      token: null,
      hasClientSecret: false,
      endpoints: [],
      allowedHost: null,
    });
    expect(connection.callbackUrl).toBe(
      `http://127.0.0.1:5188/${team.id}/${connection.id}/api/callback`,
    );
  });

  it("creates an endpoint with its router URL, from the destination URL alone", async () => {
    const { owner, team, connection } = await setup();
    const { integration } = await addEndpoint(
      { owner, team, connection },
      { connectionId: null, upstreamUrl: "https://api.acme.test/v1/cases" },
    );
    expect(integration).toMatchObject({
      name: "cases",
      status: "connected",
      authentication: "none",
      connectionId: null,
      upstreamUrl: "https://api.acme.test/v1/cases",
      routeMethod: "ANY",
      routePath: null,
      timeoutSeconds: 30,
      rateLimitPerMinute: 0,
      allowedOrigins: [],
      logRequests: true,
    });
    // The router answers on the team domain ({slug}.localhost locally; docs/team-domains.md).
    const domains = await request(`/api/teams/${team.id}/domains`, { as: owner.as });
    const { slug } = await readReply(domains, TeamDomainsSchema);
    expect(integration.routerUrl).toBe(
      `http://${slug}.localhost:5188/${integration.id}/api/router`,
    );
  });

  it("stores credentials without exposing the secret and becomes ready", async () => {
    const ctx = await setup();
    const { connection, disconnected } = await fill(ctx);
    expect(disconnected).toBe(false);
    expect(connection).toMatchObject({
      status: "ready",
      clientIdHint: "…23",
      clientIdLength: 6,
      clientSecretLength: 9,
      hasClientSecret: true,
      allowedHost: "api.acme.test",
    });
    expect(JSON.stringify(connection)).not.toContain("secret456");
    const row = await query<{ client_secret_enc: string }>(
      "select client_secret_enc from connections where id = $1",
      [ctx.connection.id],
    );
    expect(row.client_secret_enc).toMatch(/^v1\./);
    const bad = await request(ctx.base, {
      method: "PATCH",
      as: ctx.owner.as,
      json: { providerConfig: { ...ACME, tokenUrl: "http://insecure.test/token" } },
    });
    expect(bad.status).toBe(400);
  });

  it("can't connect before credentials are filled in", async () => {
    const ctx = await setup();
    expect(
      (await request(`${ctx.base}/authorize`, { method: "POST", as: ctx.owner.as })).status,
    ).toBe(400);
  });

  it("connects through OAuth and stores encrypted tokens", async () => {
    const ctx = await setup();
    await fill(ctx);
    const { authorizeUrl, res } = await connect(ctx);
    const url = new URL(authorizeUrl);
    expect(url.origin + url.pathname).toBe(ACME.authorizeUrl);
    expect(url.searchParams.get("redirect_uri")).toBe(ctx.connection.callbackUrl);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done?ok=1");

    const after = await details(ctx);
    expect(after.status).toBe("connected");
    expect(after.token?.expiresAt).toBeGreaterThan(Date.now() + 29 * 24 * 3_600_000);
    const tokens = await query(
      "select access_token_enc, refresh_token_enc from connection_tokens where connection_id = $1",
      [ctx.connection.id],
    );
    expect(tokens.access_token_enc).not.toContain("at1");
    expect(tokens.refresh_token_enc).not.toContain("rt1");
  });

  it("rejects a reused or unknown state, and records provider errors", async () => {
    const ctx = await setup();
    await fill(ctx);
    const callback = `/${ctx.team.id}/${ctx.connection.id}/api/callback`;
    const first = await connect(ctx);
    const replay = await request(
      `${callback}?code=good-code&state=${encodeURIComponent(first.state)}`,
    );
    expect(replay.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
    expect(await connection(ctx)).toMatchObject({ status: "connected", error: null });

    const bad = await connect(ctx, "bad-code");
    expect(bad.res.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
    const failed = await connection(ctx);
    expect(failed.status).toBe("failed");
    expect(failed.error).toContain("Code expired");

    const denied = await authorize(ctx);
    const refused = await request(
      `${callback}?error=access_denied&error_description=No+thanks&state=${encodeURIComponent(denied.state)}`,
    );
    expect(refused.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
    expect(await connection(ctx)).toMatchObject({ status: "failed", error: "No thanks" });
    const unknown = await request(`${callback}?code=good-code&state=nope`);
    expect(unknown.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
    expect((await details(ctx)).status).toBe("connected");
  });

  it("finishes from any device: the link is the proof, and only the newest link works", async () => {
    const ctx = await setup();
    await fill(ctx);
    const callback = `/${ctx.team.id}/${ctx.connection.id}/api/callback`;
    const older = await authorize(ctx);
    const newer = await authorize(ctx);
    expect(newer.expiresAt - Date.now()).toBeGreaterThan(29 * 60_000);
    expect(await connection(ctx)).toMatchObject({ status: "waiting" });
    // The older link was replaced; opening it changes nothing.
    await request(`${callback}?code=good-code&state=${encodeURIComponent(older.state)}`);
    expect((await details(ctx)).status).toBe("ready");
    // The newer link works with no cookie or session, as on another laptop.
    const done = await request(
      `${callback}?code=good-code&state=${encodeURIComponent(newer.state)}`,
    );
    expect(done.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done?ok=1");
    expect((await details(ctx)).status).toBe("connected");
    expect(await connection(ctx)).toMatchObject({ status: "connected", error: null });
  });

  it("reports an expired link, and keeps the connection status for admins only", async () => {
    const ctx = await setup();
    await fill(ctx);
    expect(await connection(ctx)).toMatchObject({ status: "none" });
    const { state } = await authorize(ctx);
    await query("update connection_states set expires_at = $1 where id = $2", [
      Date.now() - 1000,
      state,
    ]);
    expect(await connection(ctx)).toMatchObject({ status: "expired" });
    const late = await request(
      `/${ctx.team.id}/${ctx.connection.id}/api/callback?code=good-code&state=${encodeURIComponent(state)}`,
    );
    expect(late.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
    expect((await request(`${ctx.base}/status`)).status).toBe(401);
  });

  it("tests the connection with the configured test path", async () => {
    const ctx = await setup();
    await fill(ctx);
    await connect(ctx);
    const res = await json(await request(`${ctx.base}/test`, { method: "POST", as: ctx.owner.as }));
    expect(res).toMatchObject({ ok: true, status: 200, body: { data: { name: "Jane Doe" } } });
  });

  it("changing credentials disconnects; disconnect deletes tokens", async () => {
    const ctx = await setup();
    await fill(ctx);
    await connect(ctx);
    const renamed = await json(
      await request(ctx.base, { method: "PATCH", as: ctx.owner.as, json: { name: "EMEA" } }),
    );
    expect(renamed).toMatchObject({ disconnected: false, connection: { status: "connected" } });
    const changed = await json(
      await request(ctx.base, {
        method: "PATCH",
        as: ctx.owner.as,
        json: { clientSecret: "secret456" },
      }),
    );
    expect(changed).toMatchObject({
      disconnected: true,
      connection: { status: "ready", token: null },
    });
    await connect(ctx);
    const off = await json(
      await request(`${ctx.base}/disconnect`, { method: "POST", as: ctx.owner.as }),
    );
    expect(off).toMatchObject({ status: "ready", token: null });
  });
});

describe("router", () => {
  async function connected() {
    const ctx = await connectedEndpoint(uniqueEmail("int"));
    const { key, record } = await createKey(ctx);
    const router = `/${ctx.team.id}/${ctx.integration.id}/api/router`;
    return { ...ctx, key, record, router };
  }

  it("forwards any method with our token and without caller secrets", async ({ upstream }) => {
    const ctx = await connected();
    const res = await request(`${ctx.router}/cases/search?x=1`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${ctx.key}`,
        cookie: "session=abc",
        "content-type": "application/json",
      },
      body: JSON.stringify({ filter: 1 }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-upstream")).toBe("acme");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("x-gateway-request-id")).toMatch(/^[0-9a-z]{12}$/);
    expect(await json(res)).toHaveProperty("echo", {
      method: "POST",
      path: "/cases/search",
      query: "?x=1",
      body: '{"filter":1}',
      contentType: "application/json",
      cookie: null,
    });
    const call = upstream.state.calls.at(-1);
    if (!call?.headers.authorization) throw new Error("Missing upstream authorization");
    const token = call.headers.authorization.replace("Bearer ", "");
    expect(upstream.state.validAccess.has(token)).toBe(true);
    expect(call.headers[ACME.apiKeyHeader]).toBe("key123");
    expect(JSON.stringify(call.headers)).not.toContain(ctx.key);
  });

  it("requires a valid key for this team and integration", async () => {
    const ctx = await connected();
    expect((await request(`${ctx.router}/me`)).status).toBe(401);
    expect(
      (await request(`${ctx.router}/me`, { headers: { authorization: "Bearer sgw_nope" } })).status,
    ).toBe(401);

    const other = await connected();
    expect(
      (await request(`${ctx.router}/me`, { headers: { authorization: `Bearer ${other.key}` } }))
        .status,
    ).toBe(401);

    const scoped = await createKey(ctx, ctx.integration.id);
    expect(
      (await request(`${ctx.router}/me`, { headers: { "x-gateway-key": scoped.key } })).status,
    ).toBe(200);

    await request(`/api/teams/${ctx.team.id}/keys/${ctx.record.id}`, {
      method: "DELETE",
      as: ctx.owner.as,
    });
    expect(
      (await request(`${ctx.router}/me`, { headers: { authorization: `Bearer ${ctx.key}` } }))
        .status,
    ).toBe(401);
    const response = await request(`/api/teams/${ctx.team.id}/keys`, { as: ctx.owner.as });
    const keys = await readReply(response, GatewayKeySchema.array());
    expect(keys.map((key) => key.id)).not.toContain(ctx.record.id);
    expect(keys[0]).not.toHaveProperty("keyHash");
    expect(keys[0]).not.toHaveProperty("keyEnc");
  });

  it("lets admins copy the full key again", async () => {
    const ctx = await connected();
    expect(ctx.record.copyable).toBe(true);
    const res = await request(`/api/teams/${ctx.team.id}/keys/${ctx.record.id}/reveal`, {
      method: "POST",
      as: ctx.owner.as,
    });
    expect(res.status).toBe(200);
    expect(await json(res)).toHaveProperty("key", ctx.key);
    const missing = await request(`/api/teams/${ctx.team.id}/keys/gk_0000000000000000/reveal`, {
      method: "POST",
      as: ctx.owner.as,
    });
    expect(missing.status).toBe(404);
  });

  it("refuses path traversal and unknown integrations", async () => {
    const ctx = await connected();
    const auth = { headers: { authorization: `Bearer ${ctx.key}` } };
    expect((await request(`${ctx.router}/api%2F..%2Fx`, auth)).status).toBe(400);
    expect((await request(`/${ctx.team.id}/in_${"0".repeat(16)}/api/router/x`, auth)).status).toBe(
      404,
    );
  });

  it("refreshes once and retries when the API says 401", async ({ upstream }) => {
    const ctx = await connected();
    upstream.state.validAccess.clear(); // token revoked by the provider
    const res = await request(`${ctx.router}/me`, {
      headers: { authorization: `Bearer ${ctx.key}` },
    });
    expect(res.status).toBe(200);
    expect(upstream.state.refreshCalls).toBe(1);
    const refreshed = (await activity(ctx)).events.find(
      (event) => event.action === "token.refreshed",
    );
    expect(refreshed).toMatchObject({
      source: "gateway",
      actor: null,
      integrationId: null,
      metadata: {
        connectionId: ctx.connection.id,
        gatewayKeyId: ctx.record.id,
        reason: "upstream_401",
      },
    });
  });
});

describe("token refresh", () => {
  async function connectedWithExpiry(msFromNow: number): Promise<Endpoint> {
    const ctx = await setup();
    await fill(ctx);
    await connect(ctx);
    await query("update connection_tokens set access_expires_at = $1 where connection_id = $2", [
      Date.now() + msFromNow,
      ctx.connection.id,
    ]);
    return ctx;
  }

  it("the hourly job refreshes only tokens that expire in two hours", async ({ upstream }) => {
    const soon = await connectedWithExpiry(90 * 60_000);
    const later = await connectedWithExpiry(5 * 3_600_000);
    const { refreshExpiringTokens } = await import("../gateway/cron");
    const before = upstream.state.refreshCalls;
    const summary = await refreshExpiringTokens(env);
    expect(summary.refreshed).toBeGreaterThanOrEqual(1);
    expect(upstream.state.refreshCalls - before).toBe(summary.refreshed);
    const a = await details(soon);
    const b = await details(later);
    expect(a.token?.expiresAt).toBeGreaterThan(Date.now() + 7 * 3_600_000);
    expect(b.token?.expiresAt).toBeLessThan(Date.now() + 6 * 3_600_000);
    const soonRefresh = (await activity(soon)).events.find(
      (event) => event.action === "token.refreshed",
    );
    expect(soonRefresh).toMatchObject({
      source: "cron",
      actor: null,
      metadata: { name: "EMEA prod" },
    });
    expect((await activity(later)).events.some((event) => event.action === "token.refreshed")).toBe(
      false,
    );
  });

  it("records a manual refresh once, as the user who clicked it", async () => {
    const ctx = await connectedWithExpiry(3_600_000);
    expect(
      (await request(`${ctx.base}/refresh`, { method: "POST", as: ctx.owner.as })).status,
    ).toBe(200);
    const refreshes = (await activity(ctx)).events.filter(
      (event) => event.action === "token.refreshed",
    );
    expect(refreshes).toHaveLength(1);
    expect(refreshes[0]).toMatchObject({ source: "user", actor: { email: ctx.owner.email } });
  });

  it("marks the connection needs_reconnect after 3 failed refreshes", async ({ upstream }) => {
    const ctx = await connectedWithExpiry(-1000);
    upstream.state.failRefresh = true;
    for (let i = 0; i < 3; i++) {
      const res = await request(`${ctx.base}/refresh`, { method: "POST", as: ctx.owner.as });
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
    const after = await details(ctx);
    expect(after.status).toBe("needs_reconnect");
    expect(after.token?.refreshFailures).toBe(3);
    const { events } = await activity(ctx);
    expect(events.map((event) => event.action)).toContain("connection.needs_reconnect");
    expect(events.find((event) => event.action === "token.refresh_failed")).toMatchObject({
      source: "user",
      integrationId: null,
      metadata: { connectionId: ctx.connection.id },
    });
  });
});

describe("activity", () => {
  it("lists a team's events for members, per integration, with paging", async () => {
    const ctx = await setup();
    await fill(ctx);
    await connect(ctx);
    const mineEndpoint = await addEndpoint(ctx);
    const other = (
      await addEndpoint(ctx, {
        name: "Other",
        upstreamUrl: "https://other.acme.test/v1",
        connectionId: null,
      })
    ).integration;
    await createKey(ctx, mineEndpoint.integration.id);

    const all = await activity(ctx);
    expect(all.events.map((event) => event.action)).toEqual([
      "key.created",
      "integration.created",
      "integration.created",
      "connection.connected",
      "connection.updated",
      "connection.created",
      "team.created",
    ]);
    const mine = await activity(ctx, `?integrationId=${mineEndpoint.integration.id}`);
    const actions = mine.events.map((event) => event.action);
    expect(actions).toEqual(["key.created", "integration.created"]);
    expect(mine.events.every((event) => event.integrationName === "v1")).toBe(true);
    expect((await activity(ctx, `?integrationId=${other.id}`)).events).toHaveLength(1);

    const first = await activity(ctx, "?limit=2");
    expect(first.events).toHaveLength(2);
    expect(first.nextBefore).toBe(first.events[1]?.createdAt);
    expect((await activity(ctx, "?limit=100")).nextBefore).toBeNull();
    expect(
      (await request(`/api/teams/${ctx.team.id}/activity?integrationId=nope`, { as: ctx.owner.as }))
        .status,
    ).toBe(400);
  });
});

describe("docs", () => {
  it("serves the OpenAPI document with every route", async () => {
    const response = await request("/api/openapi.json");
    const doc = await readReply(response, z.object({ paths: sectionReply }));
    const paths = Object.keys(doc.paths);
    expect(paths).toContain("/api/teams/{teamId}/connections/{connectionId}/authorize");
    expect(paths).toContain("/{teamId}/{integrationId}/api/router/{path}");
    expect(paths).toContain("/{teamId}/{connectionId}/api/callback");
  });
});
