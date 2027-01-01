import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { expect, it as bare, vi } from "vitest";
import { z } from "zod";

import { createDb } from "../../../db/client";
import { gatewayKeys } from "../../../db/schema";
import { DAY, now } from "../../lib/time";
import { CreatedKeySchema, IntegrationSchema } from "../../schemas";
import { Gateway } from "../../schemas-gateways";
import { ACME } from "../../test/fake-oauth-api";
import { fakeProvider } from "../../test/fake-provider";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { connectedTeam } from "../test/domain-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
vi.mock("../../services/cloudflare-saas", async () =>
  (await import("../../test/fake-saas")).fakeSaasModule(),
);

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const db = (): ReturnType<typeof createDb> => createDb(env);
const gatewayList = z.tuple([Gateway], Gateway);
type Context = Awaited<ReturnType<typeof connectedTeam>>;
type GatewayRecord = z.output<typeof Gateway>;

type Assignment = { ctx: Context; original: GatewayRecord; second: GatewayRecord };
async function verifyKeyScope({ ctx, original, second }: Assignment): Promise<void> {
  const as = ctx.owner.as;
  const root = `/api/teams/${ctx.team.id}`;
  const id = ctx.integration.id;
  const patchStatus = async (path: string, body: unknown): Promise<number> =>
    (await request(path, { method: "PATCH", as, json: body })).status;
  const scoped = await readReply(
    await request(`${root}/keys`, {
      method: "POST",
      as,
      json: { name: "Scoped", integrationId: id, expiresAt: now() + DAY },
    }),
    CreatedKeySchema,
  );
  expect(
    await patchStatus(`${root}/keys/${scoped.record.id}/gateways`, {
      gatewayIds: [original.id, second.id],
    }),
  ).toBe(200);
  const call = (host: string): Promise<Response> =>
    request("/same/me", { host, headers: { authorization: `Bearer ${scoped.key}` } });
  expect((await call(original.host)).status).toBe(401);
  expect((await call(second.host)).status).toBe(200);
  await db()
    .update(gatewayKeys)
    .set({ expiresAt: now() - 1 })
    .where(eq(gatewayKeys.id, scoped.record.id));
  expect((await call(second.host)).status).toBe(401);
}
it("rolls back conflicting and foreign assignments and allows identical paths on disjoint gateways", async () => {
  const ctx = await connectedTeam();
  const other = await connectedTeam();
  const as = ctx.owner.as;
  const root = `/api/teams/${ctx.team.id}`;
  const base = `${root}/gateways`;
  const [original] = await readReply(await request(base, { as }), gatewayList);
  const [foreign] = await readReply(
    await request(`/api/teams/${other.team.id}/gateways`, { as: other.owner.as }),
    gatewayList,
  );
  const patchStatus = async (path: string, body: unknown): Promise<number> =>
    (await request(path, { method: "PATCH", as, json: body })).status;
  const createGateway = (data: object): Promise<Response> =>
    request(base, { method: "POST", as, json: { name: "New", ...data } });
  expect((await createGateway({ endpointIds: foreign.endpointIds })).status).toBe(400);
  expect((await createGateway({ keyIds: foreign.keyIds })).status).toBe(400);
  expect(await patchStatus(`${ctx.ibase}/gateways`, { gatewayIds: [foreign.id] })).toBe(400);
  expect(await patchStatus(`${base}/${foreign.id}`, { name: "X" })).toBe(404);
  for (const path of [
    "/domains",
    "/domains/address",
    "/domains/custom",
    "/discovery/groups",
    "/analytics",
    "/gateways/network",
    "/logs",
    "/apis",
  ]) {
    expect((await request(`${root + path}?gatewayId=${foreign.id}`, { as })).status).toBe(404);
  }
  await verifyDisjointRoutes(ctx, original);
});
async function verifyDisjointRoutes(ctx: Context, original: GatewayRecord): Promise<void> {
  const as = ctx.owner.as;
  const root = `/api/teams/${ctx.team.id}`;
  const base = `${root}/gateways`;
  const id = ctx.integration.id;
  const patchStatus = async (path: string, body: unknown): Promise<number> =>
    (await request(path, { method: "PATCH", as, json: body })).status;
  const createGateway = (data: object): Promise<Response> =>
    request(base, { method: "POST", as, json: { name: "New", ...data } });
  expect(await patchStatus(ctx.ibase, { routePath: "/same" })).toBe(200);
  const extra = await createGateway({ endpointIds: [id], keyIds: original.keyIds });
  const second = await readReply(extra, Gateway);
  expect(await patchStatus(`${ctx.ibase}/gateways`, { gatewayIds: [second.id] })).toBe(200);
  const updated = await readReply(await request(ctx.ibase, { as }), IntegrationSchema);
  expect(updated.routerUrl).toContain(second.host);
  const created = await readReply(
    await request(`${root}/integrations`, {
      method: "POST",
      as,
      json: { upstreamUrl: ACME.apiBaseUrl, routePath: "/same", routeMethod: "GET" },
    }),
    IntegrationSchema,
  );
  expect(created.id).not.toHaveLength(0);
  expect(
    await patchStatus(`${base}/${second.id}`, { name: "Bad", endpointIds: [id, created.id] }),
  ).toBe(409);
  const list = await readReply(await request(base, { as }), gatewayList);
  expect(list).toHaveLength(2);
  expect(list[1]).toMatchObject({ name: "New", endpointIds: [id] });
  expect(list[0].endpointIds).toEqual([created.id]);
  await verifyKeyScope({ ctx, original, second });
}
