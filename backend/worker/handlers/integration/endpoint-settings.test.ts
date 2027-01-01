import { expect, it as bare, vi } from "vitest";

import { ConnectionRecordSchema } from "../../schemas";
import { addEndpoint, connect, createKey } from "../../test/endpoint";
import type { Endpoint } from "../../test/endpoint";
import { ACME } from "../../test/fake-oauth-api";
import { fakeProvider } from "../../test/fake-provider";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { json, connectedTeam, bearer } from "../test/endpoint-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

async function verifySettings(
  ctx: Endpoint,
  firstEndpoint: { ebase: string },
  secondEndpoint: { ebase: string },
): Promise<void> {
  const edited = await json(
    await request(firstEndpoint.ebase, {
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
  const untouched = await json(await request(secondEndpoint.ebase, { as: ctx.owner.as }));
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
}
it("lists the endpoints that use a connection and keeps each endpoint's settings apart", async () => {
  const ctx = await connectedTeam();
  const firstEndpoint = await addEndpoint(ctx, {
    name: "Cases",
    routeMethod: "GET",
    routePath: "/cases",
    timeoutSeconds: 10,
    rateLimitPerMinute: 5,
    allowedOrigins: ["https://app.example.com"],
  });
  const secondEndpoint = await addEndpoint(ctx, {
    name: "Search",
    upstreamUrl: `${ACME.apiBaseUrl}/search`,
    routeMethod: "POST",
    routePath: "/search",
  });
  expect(firstEndpoint.integration.connectionId).toBe(ctx.connection.id);
  expect(secondEndpoint.integration.connection).toMatchObject({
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
  await verifySettings(ctx, firstEndpoint, secondEndpoint);
});
it("reauthorizes once for every endpoint that uses the connection", async ({ upstream }) => {
  const ctx = await connectedTeam();
  const firstEndpoint = await addEndpoint(ctx);
  const secondEndpoint = await addEndpoint(ctx, { upstreamUrl: `${ACME.apiBaseUrl}/other` });
  const { key } = await createKey(ctx);
  const callEndpoint = (id: string): Promise<Response> =>
    request(`/${ctx.team.id}/${id}/api/router/me`, bearer(key));
  expect((await callEndpoint(firstEndpoint.integration.id)).status).toBe(200);
  // The sign-in is lost, then signed in again in one place: both endpoints work again with the new token.
  upstream.state.failRefresh = true;
  upstream.state.validAccess.clear();
  expect((await callEndpoint(secondEndpoint.integration.id)).status).not.toBe(200);
  upstream.state.failRefresh = false;
  await connect(ctx);
  expect((await callEndpoint(firstEndpoint.integration.id)).status).toBe(200);
  expect((await callEndpoint(secondEndpoint.integration.id)).status).toBe(200);
});
