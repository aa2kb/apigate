import { expect, it as bare, vi } from "vitest";

import { addEndpoint, createKey } from "../../test/endpoint";
import { ACME } from "../../test/fake-oauth-api";
import { fakeProvider } from "../../test/fake-provider";
import { request } from "../../test/request";
import { failure, connectedTeam, bearer, hostOf } from "../test/endpoint-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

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

it("answers 504 when the upstream sends no response in time", async ({ upstream }) => {
  const ctx = await connectedTeam();
  const { integration } = await addEndpoint(ctx, { timeoutSeconds: 1 });
  const { key } = await createKey(ctx);
  upstream.answer = (req) =>
    new Promise((_resolve, reject) => {
      req.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });
  const res = await request(`/${ctx.team.id}/${integration.id}/api/router/me`, bearer(key));
  expect([res.status, (await failure(res)).error.code]).toEqual([504, "upstream_timeout"]);
});

it("limits requests per minute for this endpoint only", async () => {
  const ctx = await connectedTeam();
  const limited = await addEndpoint(ctx, { rateLimitPerMinute: 2 });
  const free = await addEndpoint(ctx, { upstreamUrl: `${ACME.apiBaseUrl}/free` });
  const { key } = await createKey(ctx);
  const call = (id: string): Promise<Response> =>
    request(`/${ctx.team.id}/${id}/api/router/me`, bearer(key));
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
  expect(ok.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("authorization");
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
