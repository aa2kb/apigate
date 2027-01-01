import { expect, it as bare, vi } from "vitest";

import { TeamDomainsSchema } from "../../schemas-domains";
import { addEndpoint, connect, fill } from "../../test/endpoint";
import { ACME } from "../../test/fake-oauth-api";
import { fakeProvider } from "../../test/fake-provider";
import { query } from "../../test/postgres";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { connectionTeam, json, details } from "../test/connection-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

it("creates a connection with its callback URL", async () => {
  const { team, connection } = await connectionTeam();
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
  const { owner, team, connection } = await connectionTeam();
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
  expect(integration.routerUrl).toBe(`http://${slug}.localhost:5188/${integration.id}/api/router`);
});

it("stores credentials without exposing the secret and becomes ready", async () => {
  const ctx = await connectionTeam();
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
  const ctx = await connectionTeam();
  expect(
    (await request(`${ctx.base}/authorize`, { method: "POST", as: ctx.owner.as })).status,
  ).toBe(400);
});

it("connects through OAuth and stores encrypted tokens", async () => {
  const ctx = await connectionTeam();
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

it("tests the connection with the configured test path", async () => {
  const ctx = await connectionTeam();
  await fill(ctx);
  await connect(ctx);
  const res = await json(await request(`${ctx.base}/test`, { method: "POST", as: ctx.owner.as }));
  expect(res).toMatchObject({ ok: true, status: 200, body: { data: { name: "Jane Doe" } } });
});

it("changing credentials disconnects; disconnect deletes tokens", async () => {
  const ctx = await connectionTeam();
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
