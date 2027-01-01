import { expect, it as bare, vi } from "vitest";

import { addEndpoint, authorize, connect, createKey, fill } from "../../test/endpoint";
import { ACME } from "../../test/fake-oauth-api";
import { fakeProvider } from "../../test/fake-provider";
import { request } from "../../test/request";
import { signIn } from "../../test/sign-in";
import { uniqueEmail } from "../../test/unique-email";
import { json, endpointTeam, bearer } from "../test/endpoint-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

it("serves a public upstream but still asks callers for a key", async ({ upstream }) => {
  const ctx = await endpointTeam();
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
  const call = upstream.state.calls.at(-1);
  if (!call) throw new Error("Missing upstream call");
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
  const ctx = await endpointTeam();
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
  const ctx = await endpointTeam();
  const res = await request(`/api/teams/${ctx.team.id}/integrations`, {
    method: "POST",
    as: ctx.owner.as,
    json: { upstreamUrl },
  });
  expect(res.status).toBe(400);
});

it("is for admins only and needs the destination", async () => {
  const ctx = await endpointTeam();
  const other = await signIn(uniqueEmail("epmember"), "Mo", "Member");
  const path = `/api/teams/${ctx.team.id}/integrations`;
  const createIntegration = (as: string, body: object): Promise<Response> =>
    request(path, { method: "POST", as, json: body });
  const denied = await createIntegration(other.as, { upstreamUrl: "https://api.acme.test" });
  expect(denied.status).toBe(404);
  expect((await createIntegration(ctx.owner.as, { name: "x" })).status).toBe(400);
});

it("selects the new connection after authorizing, and keeps the draft when consent is canceled", async () => {
  const ctx = await endpointTeam();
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
