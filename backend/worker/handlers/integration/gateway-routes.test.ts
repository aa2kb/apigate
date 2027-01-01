import { expect, it as bare, vi } from "vitest";
import { z } from "zod";

import { CustomDomainSchema, TeamDomainsSchema } from "../../schemas-domains";
import { Gateway, Network } from "../../schemas-gateways";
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
const gatewayList = z.tuple([Gateway], Gateway);
type Context = Awaited<ReturnType<typeof connectedTeam>>;
type GatewayRecord = z.output<typeof Gateway>;

type DomainScope = {
  ctx: Context;
  original: GatewayRecord;
  secondary: GatewayRecord;
  patch: (path: string, body: unknown) => Promise<Response>;
};
async function activatePartnerDomain({ ctx, original, secondary, patch }: DomainScope): Promise<{
  scope: string;
  host: string;
  domain: z.output<typeof CustomDomainSchema>;
}> {
  const as = ctx.owner.as;
  const scope = `?gatewayId=${secondary.id}`;
  const host = `partner1.acme.com`;
  const updateDomain = (path: string): Promise<Response> =>
    request(ctx.base + path + scope, { method: "POST", as });
  const domain = await readReply(
    await request(ctx.base + scope, { method: "POST", as, json: { hostname: host } }),
    CustomDomainSchema,
  );
  fakeSaas.activate(host);
  expect((await updateDomain(`/${domain.id}/check`)).status).toBe(200);
  expect((await updateDomain(`/${domain.id}/primary`)).status).toBe(200);
  expect((await ctx.view()).customDomains).toEqual([]);
  expect((await request(`${ctx.base}/${domain.id}`, { method: "DELETE", as })).status).toBe(404);
  expect((await patch(`${ctx.base}/slug${scope}`, { slug: original.slug })).status).toBe(409);
  const { slug, gatewayOrigin, nextAllowedAt, ...custom } = await readReply(
    await request(ctx.base + scope, { as }),
    TeamDomainsSchema.loose(),
  );
  expect(custom).toMatchObject({
    primaryHost: host,
    teamHost: secondary.host,
    customDomains: [{ isPrimary: true, hostname: host }],
  });
  expect(await json(await request(`${ctx.base}/custom${scope}`, { as }))).toEqual(custom);
  expect(await json(await request(`${ctx.base}/address${scope}`, { as }))).toEqual({
    slug,
    teamHost: secondary.host,
    gatewayOrigin,
    nextAllowedAt,
  });
  expect(gatewayOrigin).toBe(`http://${host}:5188`);
  expect(await json(await request(`${ctx.base}/custom`, { as }))).toMatchObject({
    maxCustomDomains: 4,
    customDomains: [],
  });
  return { scope, host, domain };
}
it("shares records, filters routes, preserves the old URL and isolates custom domains", async () => {
  const ctx = await connectedTeam();
  const as = ctx.owner.as;
  const root = `/api/teams/${ctx.team.id}`;
  const base = `${root}/gateways`;
  const [original] = await readReply(await request(base, { as }), gatewayList);
  const endpointId = ctx.integration.id;
  const [keyId] = original.keyIds;
  expect(original).toMatchObject({ isDefault: true, endpointIds: [endpointId] });
  const secondary = await createPartnerGateway(base, as);
  const call = async (
    host: string,
    path = `/${endpointId}/api/router/me`,
    key = ctx.key,
  ): Promise<number> =>
    (await request(path, { host, headers: { authorization: `Bearer ${key}` } })).status;
  expect(await call(secondary.host)).toBe(401);
  const patch = (path: string, body: unknown): Promise<Response> =>
    request(path, { method: "PATCH", as, json: body });
  expect(
    (
      await patch(`${base}/${secondary.id}`, {
        name: "Partner",
        endpointIds: [endpointId],
        keyIds: [keyId],
      })
    ).status,
  ).toBe(200);
  expect((await patch(ctx.ibase, { routePath: "/shared" })).status).toBe(200);
  expect(await call(secondary.host, "/shared/me")).toBe(200);
  expect(await call(original.host)).toBe(200);
  const { scope, host, domain } = await activatePartnerDomain({ ctx, original, secondary, patch });
  expect(await call(host)).toBe(200);
  await verifyNetwork(`${base}/network${scope}`, as, ctx.connection.id);
  expect(
    (await patch(`${root}/keys/${keyId}/gateways`, { gatewayIds: [original.id] })).status,
  ).toBe(200);
  expect(await call(host)).toBe(401);
  expect(await call(original.host)).toBe(200);
  expect((await patch(`${base}/${secondary.id}`, { keyIds: [keyId] })).status).toBe(200);
  expect((await patch(`${ctx.ibase}/gateways`, { gatewayIds: [original.id] })).status).toBe(200);
  expect(await call(host)).toBe(404);
  expect(await call(host, "/shared/me")).toBe(404);
  expect(await call(original.host, "/shared/me")).toBe(200);
  expect((await request(`${ctx.base}/${domain.id}${scope}`, { method: "DELETE", as })).status).toBe(
    200,
  );
});

async function createPartnerGateway(base: string, as: string): Promise<GatewayRecord> {
  const createGateway = (name: string): Promise<Response> =>
    request(base, { method: "POST", as, json: { name } });
  const secondary = await readReply(await createGateway("Staging"), Gateway);
  expect(secondary).toMatchObject({ isDefault: false, keyIds: [], endpointIds: [] });
  expect((await createGateway("staging")).status).toBe(409);
  return secondary;
}

async function verifyNetwork(path: string, as: string, connectionId: string): Promise<void> {
  const network = await json(await request(path, { as }));
  const graph = Network.parse(network);
  expect(graph.gateways).toHaveLength(1);
  expect(network).toHaveProperty("auth", [{ id: connectionId, name: "Acme" }]);
  expect(JSON.stringify(network)).not.toMatch(/secret456|sgw_|keyHash|keyEnc/);
}
