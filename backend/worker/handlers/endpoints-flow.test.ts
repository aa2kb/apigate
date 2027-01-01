import { env } from "cloudflare:workers";
import { describe, expect, it as bare, vi } from "vitest";
import { z } from "zod";

import { createDb } from "../../db/client";
import { getCipher } from "../lib/cipher";
import { ConnectionRecordSchema, ErrorSchema, MeSchema } from "../schemas";
import { TeamDomainsSchema } from "../schemas-domains";
import { adoptLegacyTokens } from "../services/tokens";
import { addEndpoint, authorize, connect, createKey, fill, setupEndpoint } from "../test/endpoint";
import type { Endpoint } from "../test/endpoint";
import { ACME } from "../test/fake-oauth-api";
import { fakeProvider } from "../test/fake-provider";
import { query } from "../test/postgres";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { signIn } from "../test/sign-in";
import { uniqueEmail } from "../test/unique-email";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const json = (res: Response): Promise<unknown> => res.json();
const failure = (res: Response): Promise<ReturnType<typeof ErrorSchema.parse>> =>
  readReply(res, ErrorSchema);
const cipherConfig = z.object({ TOKEN_ENCRYPTION_KEY: z.string() });

const setup = (): Promise<Endpoint> => setupEndpoint(uniqueEmail("ep"));

/** A signed-in team with a connected connection. */
async function connectedTeam(): Promise<Endpoint> {
  const ctx = await setup();
  await fill(ctx);
  await connect(ctx);
  return ctx;
}

const bearer = (key: string) => ({ headers: { authorization: `Bearer ${key}` } });
async function hostOf(ctx: Endpoint): Promise<string> {
  const res = await request(`/api/teams/${ctx.team.id}/domains`, { as: ctx.owner.as });
  return `${(await readReply(res, TeamDomainsSchema)).slug}.localhost`;
}

describe("endpoint from a destination URL", () => {
  it("serves a public upstream but still asks callers for a key", async ({ upstream }) => {
    const ctx = await setup();
    const { integration } = await addEndpoint(ctx, {
      connectionId: null,
      upstreamUrl: "https://api.acme.test/v1/",
      name: "Public API",
    });
    expect(integration).toMatchObject({
      name: "Public API",
      status: "connected",
      authentication: "none",
      connection: null,
      upstreamUrl: "https://api.acme.test/v1",
    });
    const router = `/${ctx.team.id}/${integration.id}/api/router/me`;
    expect((await request(router)).status).toBe(401);
    const { key } = await createKey(ctx);
    upstream.answer = () => Response.json({ ok: true });
    expect((await request(router, bearer(key))).status).toBe(200);
    const call = upstream.state.calls.at(-1)!;
    expect(call.url).toBe("https://api.acme.test/v1/me");
    expect(call.headers.authorization).toBeUndefined();
    expect(call.headers[ACME.apiKeyHeader]).toBeUndefined();
    // Nothing after the router URL: the destination is called exactly as entered.
    expect(
      (await request(`/${ctx.team.id}/${integration.id}/api/router/?q=1`, bearer(key))).status,
    ).toBe(200);
    expect(upstream.state.calls.at(-1)?.url).toBe("https://api.acme.test/v1?q=1");
  });

  it("names the endpoint after the last path segment or the host", async () => {
    const ctx = await setup();
    expect(
      (
        await addEndpoint(ctx, {
          connectionId: null,
          upstreamUrl: "https://api.acme.test/v1/invoices",
        })
      ).integration.name,
    ).toBe("invoices");
    expect(
      (await addEndpoint(ctx, { connectionId: null, upstreamUrl: "https://hooks.acme.test" }))
        .integration.name,
    ).toBe("hooks.acme.test");
  });

  it.each([
    ["http://api.acme.test", "https"],
    ["https://user:pw@api.acme.test", "https"],
    ["https://localhost/x", "https"],
    ["https://10.0.0.1/x", "https"],
    ["not a url", "https"],
  ])("refuses the destination %s", async (upstreamUrl) => {
    const ctx = await setup();
    const res = await request(`/api/teams/${ctx.team.id}/integrations`, {
      method: "POST",
      as: ctx.owner.as,
      json: { upstreamUrl },
    });
    expect(res.status).toBe(400);
  });

  it("is for admins only and needs the destination", async () => {
    const ctx = await setup();
    const other = await signIn(uniqueEmail("epmember"), "Mo", "Member");
    const path = `/api/teams/${ctx.team.id}/integrations`;
    const createIntegration = (as: string, body: object): Promise<Response> =>
      request(path, { method: "POST", as, json: body });
    const denied = await createIntegration(other.as, { upstreamUrl: "https://api.acme.test" });
    expect(denied.status).toBe(404);
    expect((await createIntegration(ctx.owner.as, { name: "x" })).status).toBe(400);
  });
});

describe("one connection on several endpoints", () => {
  it("lists the endpoints that use a connection and keeps each endpoint's settings apart", async () => {
    const ctx = await connectedTeam();
    const a = await addEndpoint(ctx, {
      name: "Cases",
      routeMethod: "GET",
      routePath: "/cases",
      timeoutSeconds: 10,
      rateLimitPerMinute: 5,
      allowedOrigins: ["https://app.example.com"],
    });
    const b = await addEndpoint(ctx, {
      name: "Search",
      upstreamUrl: `${ACME.apiBaseUrl}/search`,
      routeMethod: "POST",
      routePath: "/search",
    });
    expect(a.integration.connectionId).toBe(ctx.connection.id);
    expect(b.integration.connection).toMatchObject({
      id: ctx.connection.id,
      name: "EMEA prod",
      status: "connected",
      allowedHost: "api.acme.test",
    });

    const auth = { as: ctx.owner.as };
    const connection = await readReply(await request(ctx.base, auth), ConnectionRecordSchema);
    expect(connection.endpoints.map((item) => item.name)).toEqual(["Cases", "Search"]);
    const path = `/api/teams/${ctx.team.id}/connections`;
    const list = await readReply(await request(path, auth), ConnectionRecordSchema.array());
    expect(list).toHaveLength(1);
    expect(list[0]?.endpoints).toHaveLength(2);

    const edited = await json(
      await request(a.ebase, {
        method: "PATCH",
        as: ctx.owner.as,
        json: {
          timeoutSeconds: 60,
          rateLimitPerMinute: 100,
          logRequests: false,
          allowedOrigins: [],
          routePath: "/cases-v2",
        },
      }),
    );
    expect(edited).toMatchObject({
      timeoutSeconds: 60,
      rateLimitPerMinute: 100,
      logRequests: false,
      allowedOrigins: [],
      routePath: "/cases-v2",
      routeMethod: "GET",
    });
    const untouched = await json(await request(b.ebase, { as: ctx.owner.as }));
    expect(untouched).toMatchObject({
      name: "Search",
      timeoutSeconds: 30,
      rateLimitPerMinute: 0,
      logRequests: true,
      allowedOrigins: [],
      routePath: "/search",
      routeMethod: "POST",
      connectionId: ctx.connection.id,
      status: "connected",
    });
    expect(await json(await request(ctx.base, { as: ctx.owner.as }))).toMatchObject({
      status: "connected",
    });
  });

  it("reauthorizes once for every endpoint that uses the connection", async ({ upstream }) => {
    const ctx = await connectedTeam();
    const a = await addEndpoint(ctx);
    const b = await addEndpoint(ctx, { upstreamUrl: `${ACME.apiBaseUrl}/other` });
    const { key } = await createKey(ctx);
    const get = (id: string) => request(`/${ctx.team.id}/${id}/api/router/me`, bearer(key));
    expect((await get(a.integration.id)).status).toBe(200);
    // The sign-in is lost, then signed in again in one place: both endpoints work again with the new token.
    upstream.state.failRefresh = true;
    upstream.state.validAccess.clear();
    expect((await get(b.integration.id)).status).not.toBe(200);
    upstream.state.failRefresh = false;
    await connect(ctx);
    expect((await get(a.integration.id)).status).toBe(200);
    expect((await get(b.integration.id)).status).toBe(200);
  });

  it("refuses a destination outside the connection's allowed host, and a connection that isn't connected", async () => {
    const ctx = await connectedTeam();
    const post = (json: object): Promise<Response> =>
      request(`/api/teams/${ctx.team.id}/integrations`, { method: "POST", as: ctx.owner.as, json });
    const wrong = await post({
      upstreamUrl: "https://evil.test/v1",
      connectionId: ctx.connection.id,
    });
    expect(wrong.status).toBe(400);
    expect((await failure(wrong)).error.message).toContain("allowed host");
    const draft = await readReply(
      await request(`/api/teams/${ctx.team.id}/connections`, {
        method: "POST",
        as: ctx.owner.as,
        json: { name: "Fresh", providerConfig: { ...ACME } },
      }),
      ConnectionRecordSchema,
    );
    expect((await post({ upstreamUrl: ACME.apiBaseUrl, connectionId: draft.id })).status).toBe(400);
    expect(
      (await post({ upstreamUrl: ACME.apiBaseUrl, connectionId: "cn_0000000000000000" })).status,
    ).toBe(400);

    const { ebase } = await addEndpoint(ctx);
    expect(
      (
        await request(ebase, {
          method: "PATCH",
          as: ctx.owner.as,
          json: { upstreamUrl: "https://evil.test/v1" },
        })
      ).status,
    ).toBe(400);
    // Moving it to a public upstream is allowed and removes the authentication.
    const moved = await json(
      await request(ebase, {
        method: "PATCH",
        as: ctx.owner.as,
        json: { upstreamUrl: "https://evil.test/v1", connectionId: null },
      }),
    );
    expect(moved).toMatchObject({
      authentication: "none",
      connectionId: null,
      status: "connected",
    });
  });

  it("can't be used from another team", async () => {
    const ctx = await connectedTeam();
    const other = await setup();
    const res = await request(`/api/teams/${other.team.id}/integrations`, {
      method: "POST",
      as: other.owner.as,
      json: { upstreamUrl: ACME.apiBaseUrl, connectionId: ctx.connection.id },
    });
    expect(res.status).toBe(400);
    expect((await request(ctx.base, { as: other.owner.as })).status).toBe(404);
  });

  it("refuses to delete a connection that endpoints use, and keeps it when an endpoint goes", async () => {
    const ctx = await connectedTeam();
    const a = await addEndpoint(ctx);
    expect((await request(ctx.base, { method: "DELETE", as: ctx.owner.as })).status).toBe(409);
    expect((await request(a.ebase, { method: "DELETE", as: ctx.owner.as })).status).toBe(200);
    expect(await json(await request(ctx.base, { as: ctx.owner.as }))).toMatchObject({
      status: "connected",
      endpoints: [],
    });
    expect((await request(ctx.base, { method: "DELETE", as: ctx.owner.as })).status).toBe(200);
  });

  it("won't move the allowed host away from endpoints that use it", async () => {
    const ctx = await connectedTeam();
    await addEndpoint(ctx);
    const res = await request(ctx.base, {
      method: "PATCH",
      as: ctx.owner.as,
      json: { providerConfig: { ...ACME, apiBaseUrl: "https://api.other.test/v1" } },
    });
    expect(res.status).toBe(409);
  });
});

describe("new OAuth connection from a draft", () => {
  it("selects the new connection after authorizing, and keeps the draft when consent is canceled", async () => {
    const ctx = await setup();
    const callback = `/${ctx.team.id}/${ctx.connection.id}/api/callback`;
    await fill(ctx);
    // Cancel at the provider: the connection isn't connected and can't be attached.
    const canceled = await authorize(ctx);
    await request(`${callback}?error=access_denied&state=${encodeURIComponent(canceled.state)}`);
    expect(await json(await request(`${ctx.base}/status`, { as: ctx.owner.as }))).toMatchObject({
      status: "failed",
    });
    expect(await json(await request(ctx.base, { as: ctx.owner.as }))).toMatchObject({
      status: "ready",
    });
    const refused = await request(`/api/teams/${ctx.team.id}/integrations`, {
      method: "POST",
      as: ctx.owner.as,
      json: { upstreamUrl: ACME.apiBaseUrl, connectionId: ctx.connection.id },
    });
    expect(refused.status).toBe(400);
    // Authorize for real: now it can be attached.
    expect((await connect(ctx)).res.status).toBe(302);
    expect(await json(await request(`${ctx.base}/status`, { as: ctx.owner.as }))).toMatchObject({
      status: "connected",
    });
    const { integration } = await addEndpoint(ctx);
    expect(integration).toMatchObject({
      status: "connected",
      authentication: "oauth",
      connection: { id: ctx.connection.id },
    });
  });
});

describe("route on the team domain", () => {
  it("serves the endpoint under its own method and gateway path", async ({ upstream }) => {
    const ctx = await connectedTeam();
    const host = await hostOf(ctx);
    const { integration } = await addEndpoint(ctx, { routeMethod: "GET", routePath: "/cases" });
    const { key } = await createKey(ctx);
    expect(integration.routeUrl).toBe(`http://${host}:5188/cases`);
    const res = await request("/cases/42?x=1", { host, ...bearer(key) });
    expect(res.status).toBe(200);
    expect(upstream.state.calls.at(-1)?.url).toBe("https://api.acme.test/v1/42?x=1");
    expect((await request("/cases", { host })).status).toBe(401);
    // Another method or path is not this endpoint.
    expect((await request("/cases", { host, method: "POST", ...bearer(key) })).status).toBe(404);
    expect((await request("/casesx", { host, ...bearer(key) })).status).toBe(404);
    // The router URL keeps working and enforces the method too.
    const router = `/${integration.id}/api/router/me`;
    expect((await request(router, { host, ...bearer(key) })).status).toBe(200);
    const post = await request(router, { host, method: "POST", ...bearer(key), body: "{}" });
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET");
  });

  it("refuses a method and path that another endpoint of the team already uses", async () => {
    const ctx = await connectedTeam();
    await addEndpoint(ctx, { routeMethod: "GET", routePath: "/cases" });
    const clash = await request(`/api/teams/${ctx.team.id}/integrations`, {
      method: "POST",
      as: ctx.owner.as,
      json: {
        upstreamUrl: ACME.apiBaseUrl,
        connectionId: ctx.connection.id,
        routeMethod: "GET",
        routePath: "/cases",
      },
    });
    expect(clash.status).toBe(409);
    expect((await failure(clash)).error.message).toBe(
      "This method and gateway path are already in use.",
    );
    await addEndpoint(ctx, { routeMethod: "POST", routePath: "/cases" });
    for (const routePath of [
      "cases",
      "/cases?x=1",
      "/a#b",
      "/../x",
      `/in_${"a".repeat(16)}/api/router`,
    ]) {
      const res = await request(`/api/teams/${ctx.team.id}/integrations`, {
        method: "POST",
        as: ctx.owner.as,
        json: { upstreamUrl: ACME.apiBaseUrl, routePath },
      });
      expect(res.status).toBe(400);
    }
  });
});

describe("per endpoint settings at the gateway", () => {
  it("answers 504 when the upstream sends no response in time", async ({ upstream }) => {
    const ctx = await connectedTeam();
    const { integration } = await addEndpoint(ctx, { timeoutSeconds: 1 });
    const { key } = await createKey(ctx);
    upstream.answer = (req) =>
      new Promise((_, reject) =>
        req.signal.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        ),
      );
    const res = await request(`/${ctx.team.id}/${integration.id}/api/router/me`, bearer(key));
    expect([res.status, (await failure(res)).error.code]).toEqual([504, "upstream_timeout"]);
  });

  it("limits requests per minute for this endpoint only", async () => {
    const ctx = await connectedTeam();
    const limited = await addEndpoint(ctx, { rateLimitPerMinute: 2 });
    const free = await addEndpoint(ctx, { upstreamUrl: `${ACME.apiBaseUrl}/free` });
    const { key } = await createKey(ctx);
    const call = (id: string) => request(`/${ctx.team.id}/${id}/api/router/me`, bearer(key));
    expect([
      (await call(limited.integration.id)).status,
      (await call(limited.integration.id)).status,
    ]).toEqual([200, 200]);
    const third = await call(limited.integration.id);
    expect(third.status).toBe(429);
    expect(Number(third.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await failure(third)).error.code).toBe("rate_limited");
    expect((await call(free.integration.id)).status).toBe(200);
  });

  it("answers browser preflights and adds CORS headers for allowed origins only", async () => {
    const ctx = await connectedTeam();
    const { integration } = await addEndpoint(ctx, { allowedOrigins: ["https://app.example.com"] });
    const { key } = await createKey(ctx);
    const url = `/${ctx.team.id}/${integration.id}/api/router/me`;
    const preflight = (origin: string): Promise<Response> =>
      request(url, {
        method: "OPTIONS",
        headers: {
          origin,
          "access-control-request-method": "GET",
          "access-control-request-headers": "authorization",
        },
      });
    const ok = await preflight("https://app.example.com");
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://app.example.com");
    expect(ok.headers.get("access-control-allow-headers")?.toLowerCase()).toContain(
      "authorization",
    );
    expect(
      (await preflight("https://evil.test")).headers.get("access-control-allow-origin"),
    ).toBeNull();
    const actual = await request(url, {
      headers: { origin: "https://app.example.com", authorization: `Bearer ${key}` },
    });
    expect(actual.status).toBe(200);
    expect(actual.headers.get("access-control-allow-origin")).toBe("https://app.example.com");
    const foreign = await request(url, {
      headers: { origin: "https://evil.test", authorization: `Bearer ${key}` },
    });
    expect(foreign.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("endpoints that existed before connections", () => {
  it("keep their id, URL, access and sign-in when the migration runs", async ({ upstream }) => {
    const ctx = await setup();
    const me = await readReply(await request("/api/me", { as: ctx.owner.as }), MeSchema);
    const cipher = await getCipher(cipherConfig.parse(env));
    const id = "in_legacy0000000001";
    const t = Date.now();
    await query(
      "insert into integrations (id, team_id, provider, name, status, client_id, client_secret_enc, provider_config, created_by, created_at, updated_at) values ($1, $2, 'oauth2', 'Old endpoint', 'connected', 'key123', $3, $4, $5, $6, $7)",
      [id, ctx.team.id, await cipher.encrypt("secret456"), JSON.stringify(ACME), me.user.id, t, t],
    );
    await query(
      "insert into oauth_tokens (integration_id, access_token_enc, refresh_token_enc, token_type, access_expires_at, refreshed_at, refresh_failures, key_version) values ($1, $2, $3, 'Bearer', $4, $5, 0, $6)",
      [
        id,
        await cipher.encrypt("at-legacy"),
        await cipher.encrypt("rt-legacy"),
        t + 5 * 3_600_000,
        t,
        cipher.version,
      ],
    );
    upstream.state.validAccess.add("at-legacy");
    const { key } = await createKey(ctx);

    // A retained legacy record has the same id on both sides after import.
    await query(
      `insert into connections (id, team_id, provider, name, status, client_id, client_secret_enc, provider_config, created_by, created_at, updated_at)
      select id, team_id, provider, name, status, client_id, client_secret_enc, provider_config, created_by, created_at, updated_at
      from integrations where id=$1`,
      [id],
    );
    await query(
      `update integrations set connection_id=id, upstream_url=provider_config->>'apiBaseUrl', timeout_seconds=120 where id=$1`,
      [id],
    );
    await adoptLegacyTokens(createDb(env), id);

    const integration = await json(
      await request(`/api/teams/${ctx.team.id}/integrations/${id}`, { as: ctx.owner.as }),
    );
    expect(integration).toMatchObject({
      id,
      name: "Old endpoint",
      status: "connected",
      authentication: "oauth",
      connectionId: id,
      upstreamUrl: ACME.apiBaseUrl,
      timeoutSeconds: 120,
      routePath: null,
      rateLimitPerMinute: 0,
      logRequests: true,
    });
    const path = `/api/teams/${ctx.team.id}/connections/${id}`;
    const connection = await json(await request(path, { as: ctx.owner.as }));
    expect(connection).toMatchObject({
      id,
      status: "connected",
      allowedHost: "api.acme.test",
      hasClientSecret: true,
      endpoints: [{ id, name: "Old endpoint" }],
    });
    const callback = `http://127.0.0.1:5188/${ctx.team.id}/${id}/api/callback`;
    expect(connection).toHaveProperty("callbackUrl", callback);

    // The same gateway URL and the same gateway key work, signed with the saved token.
    const res = await request(`/${ctx.team.id}/${id}/api/router/me`, bearer(key));
    expect(res.status).toBe(200);
    expect(upstream.state.calls.at(-1)?.headers.authorization).toBe("Bearer at-legacy");

    // The previous version, still running during the deploy, rotates the token: the newer one is taken over.
    const newer = t + 60_000;
    await query(
      "update oauth_tokens set access_token_enc = $1, refresh_token_enc = $2, refreshed_at = $3, access_expires_at = $4 where integration_id = $5",
      [
        await cipher.encrypt("at-rotated"),
        await cipher.encrypt("rt-rotated"),
        newer,
        newer + 3_600_000,
        id,
      ],
    );
    // Reading the connection takes the newer token over; the access token the gateway already holds stays valid until it expires.
    const refreshed = await request(path, { as: ctx.owner.as });
    expect(await json(refreshed)).toMatchObject({ status: "connected" });
    const row = await query<{ access_token_enc: string; refreshed_at: number }>(
      "select access_token_enc, refreshed_at::float8 from connection_tokens where connection_id = $1",
      [id],
    );
    expect(row.refreshed_at).toBe(newer);
    expect(await cipher.decrypt(row.access_token_enc)).toBe("at-rotated");
  });
});
