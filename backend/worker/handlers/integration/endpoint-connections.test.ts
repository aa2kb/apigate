import { expect, it as bare, vi } from "vitest";

import { ConnectionRecordSchema } from "../../schemas";
import { addEndpoint } from "../../test/endpoint";
import type { Endpoint } from "../../test/endpoint";
import { ACME } from "../../test/fake-oauth-api";
import { fakeProvider } from "../../test/fake-provider";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { json, failure, endpointTeam, connectedTeam } from "../test/endpoint-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

it("refuses a destination outside the connection's allowed host, and a connection that isn't connected", async () => {
  const ctx = await connectedTeam();
  const createEndpoint = (payload: object): Promise<Response> =>
    request(`/api/teams/${ctx.team.id}/integrations`, {
      method: "POST",
      as: ctx.owner.as,
      json: payload,
    });
  const wrong = await createEndpoint({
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
  expect(
    (await createEndpoint({ upstreamUrl: ACME.apiBaseUrl, connectionId: draft.id })).status,
  ).toBe(400);
  expect(
    (await createEndpoint({ upstreamUrl: ACME.apiBaseUrl, connectionId: "cn_0000000000000000" }))
      .status,
  ).toBe(400);

  await verifyConnectionRemoval(ctx);
});
async function verifyConnectionRemoval(ctx: Endpoint): Promise<void> {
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
}
it("can't be used from another team", async () => {
  const ctx = await connectedTeam();
  const other = await endpointTeam();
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
  const firstEndpoint = await addEndpoint(ctx);
  expect((await request(ctx.base, { method: "DELETE", as: ctx.owner.as })).status).toBe(409);
  expect((await request(firstEndpoint.ebase, { method: "DELETE", as: ctx.owner.as })).status).toBe(
    200,
  );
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
