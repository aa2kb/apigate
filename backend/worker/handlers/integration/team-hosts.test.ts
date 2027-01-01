import { expect, it as bare, vi } from "vitest";

import { ConnectionRecordSchema, IntegrationSchema } from "../../schemas";
import { fakeProvider } from "../../test/fake-provider";
import { fakeSaas } from "../../test/fake-saas";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { connectedTeam } from "../test/domain-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
vi.mock("../../services/cloudflare-saas", async () =>
  (await import("../../test/fake-saas")).fakeSaasModule(),
);

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const json = (res: Response): Promise<unknown> => res.json();
it("answers on the team domain and an active custom domain, with the team from the host", async () => {
  const ctx = await connectedTeam();
  const { slug } = await ctx.view();
  const auth = { headers: { authorization: `Bearer ${ctx.key}` } };
  const path = `/${ctx.integration.id}/api/router/me`;

  const res = await request(path, { ...auth, host: `${slug}.localhost` });
  expect(res.status).toBe(200);
  expect(await json(res)).toHaveProperty("data.name", "Jane Doe");

  const response = await request(ctx.ibase, { as: ctx.owner.as });
  const integration = await readReply(response, IntegrationSchema);
  expect(integration.routerUrl).toBe(
    `http://${slug}.localhost:5188/${ctx.integration.id}/api/router`,
  );
  const connection = await readReply(
    await request(`/api/teams/${ctx.team.id}/connections/${ctx.connection.id}`, {
      as: ctx.owner.as,
    }),
    ConnectionRecordSchema,
  );
  expect(connection.callbackUrl).toBe(
    `http://127.0.0.1:5188/${ctx.team.id}/${ctx.connection.id}/api/callback`,
  );

  const host = `gw1.acme.com`;
  const domain = await ctx.addDomain(host);
  fakeSaas.activate(host);
  await request(`${ctx.base}/${domain.id}/check`, { method: "POST", as: ctx.owner.as });
  await request(`${ctx.base}/${domain.id}/primary`, { method: "POST", as: ctx.owner.as });
  expect((await request(path, { ...auth, host })).status).toBe(200);
  expect(await json(await request(ctx.ibase, { as: ctx.owner.as }))).toHaveProperty(
    "routerUrl",
    `http://${host}:5188/${ctx.integration.id}/api/router`,
  );

  // The old apigate.dev path form keeps working.
  expect((await request(`/${ctx.team.id}${path}`, auth)).status).toBe(200);
});

it("serves nothing else on team hosts and rejects other teams' keys and unknown labels", async () => {
  const ctx = await connectedTeam();
  const other = await connectedTeam();
  const { slug } = await ctx.view();
  const host = `${slug}.localhost`;
  const path = `/${ctx.integration.id}/api/router/me`;

  for (const route of ["/", "/api/me", "/app", `/${ctx.team.id}${path}`]) {
    const res = await request(route, { host, as: ctx.owner.as });
    expect(res.status).toBe(404);
    expect(await json(res)).toEqual({ error: { code: "not_found", message: "Not found" } });
  }
  expect(
    (await request(path, { host, headers: { authorization: `Bearer ${other.key}` } })).status,
  ).toBe(401);
  expect(
    (
      await request(`/${other.integration.id}/api/router/me`, {
        host,
        headers: { authorization: `Bearer ${other.key}` },
      })
    ).status,
  ).toBe(401);
  expect(
    (
      await request(path, {
        host: "nobody-here.localhost",
        headers: { authorization: `Bearer ${ctx.key}` },
      })
    ).status,
  ).toBe(404);
});

it("stops answering on the old team domain after a change", async () => {
  const ctx = await connectedTeam();
  const { slug: old } = await ctx.view();
  const auth = { headers: { authorization: `Bearer ${ctx.key}` } };
  const path = `/${ctx.integration.id}/api/router/me`;
  await request(`${ctx.base}/slug`, {
    method: "PATCH",
    as: ctx.owner.as,
    json: { slug: `renamed-1` },
  });
  expect((await request(path, { ...auth, host: `${old}.localhost` })).status).toBe(404);
  expect((await request(path, { ...auth, host: `renamed-1.localhost` })).status).toBe(200);
});
