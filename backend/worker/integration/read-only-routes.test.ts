import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { expect, it as bare } from "vitest";

import { createApp } from "../app";
import { empty } from "../schemas-identity";
import { databaseSnapshot } from "../test/database-snapshot";
import { fakeProvider } from "../test/fake-provider";
import { readRouteFixture } from "../test/read-route-fixture";
import { TEST_ORIGIN } from "../test/request";

const it = bare.extend("upstream", { auto: true }, fakeProvider);

type Fixture = Awaited<ReturnType<typeof readRouteFixture>>;

/** Every path pattern that answers a GET. */
function readPatterns(app: ReturnType<typeof createApp>): Set<string> {
  const reads = app.routes.filter(({ method, path }) => {
    const answersGet = method === "GET" || method === "ALL";
    return answersGet && path !== "*" && path !== "/*";
  });
  return new Set(reads.map(({ path }) => path));
}

/** The pattern with the stored IDs of the fixture filled in. */
function realPath(pattern: string, { aliases, values, teamId }: Fixture): string {
  const filled = pattern
    .replaceAll(/:(\w+)/g, (_, id: string) => {
      const value = values[id];
      if (value === undefined && !aliases[pattern]) {
        throw new Error(`Missing read fixture for ${pattern}`);
      }
      return value ?? "";
    })
    .replace("*", "me");
  const path = aliases[pattern] ?? filled;
  if (path.endsWith("/sharing")) return `${path}?kind=gateways&ids=gw_${teamId.slice(3)}`;
  return path.endsWith("/slug-check") ? `${path}?slug=sample-read` : path;
}

/** What the paused service answers on a GET of this path. */
function expectedStatus(path: string): number {
  if (path.endsWith("/api/callback") || path.startsWith("/in_")) return 503;
  if (path.startsWith("/docs")) return 404;
  return path === "/api/docs" ? 301 : 200;
}

/** Calls the paused service: a POST when there is a body to send. */
async function visit(
  { app, as, key, bindings }: Fixture & { app: ReturnType<typeof createApp> },
  path: string,
  post?: object,
): Promise<Response> {
  const ctx = createExecutionContext();
  const authorization = path.includes("/api/router") ? `Bearer ${key}` : as;
  const call = new Request(TEST_ORIGIN + path, {
    method: post ? "POST" : "GET",
    headers: { authorization, "content-type": "application/json" },
    body: post ? JSON.stringify(post) : null,
  });
  const res = await app.fetch(call, bindings, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

it("serves every GET, returning onboarding and previews without changing any table", async () => {
  const fixture = await readRouteFixture("read-routes@example.com");
  const app = createApp();
  const service = { ...fixture, app };
  const before = await databaseSnapshot();
  const patterns = readPatterns(app);
  for (const pattern of patterns) {
    const path = realPath(pattern, fixture);
    const res = await visit(service, path);
    const expected = expectedStatus(path);
    expect.soft(res.status, path).toBe(expected);
    if (expected === 503) expect(res.headers.get("Retry-After")).toBe("60");
  }
  expect(patterns.size).toBeGreaterThan(40);
  expect(fixture.send).toHaveBeenCalledTimes(2);

  const base = `/api/teams/${fixture.teamId}`;
  const samples = ["/items/1", "/items/2", "/items/3"];
  const previews: [string, object?][] = [
    [`${base}/users?q=sample`],
    ["/api/onboarding", {}],
    [`${base}/groups/preview`, { pattern: "/items/{id}" }],
    [`${base}/groups/suggest`, { samples }],
    [`${fixture.ebase}/identity/preview`, { rule: empty }],
    [`${fixture.ebase}/transform-preview`, { direction: "request" }],
  ];
  for (const [path, body] of previews) {
    expect.soft((await visit(service, path, body)).status, path).toBe(200);
  }
  expect(await databaseSnapshot()).toEqual(before);
}, 30_000);
