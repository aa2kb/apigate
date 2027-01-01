import { expect, it as bare, vi } from "vitest";

import { GatewayKeySchema } from "../../schemas";
import { connectedEndpoint, createKey } from "../../test/endpoint";
import { ACME } from "../../test/fake-oauth-api";
import { fakeProvider } from "../../test/fake-provider";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { uniqueEmail } from "../../test/unique-email";
import { json, activity } from "../test/connection-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

async function connected(): Promise<
  Awaited<ReturnType<typeof connectedEndpoint>> &
    Pick<Awaited<ReturnType<typeof createKey>>, "key" | "record"> & { router: string }
> {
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
    (await request(`${ctx.router}/me`, { headers: { authorization: `Bearer ${ctx.key}` } })).status,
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
