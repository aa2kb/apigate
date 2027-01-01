import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it as bare, vi } from "vitest";
import { z } from "zod";

import { createDb } from "../../db/client";
import { gatewayKeys, teamDomains, teamMembers } from "../../db/schema";
import { DAY, now } from "../lib/time";
import { ConnectionRecordSchema, CreatedKeySchema, IntegrationSchema, MeSchema } from "../schemas";
import { ActivityPageSchema } from "../schemas-activity";
import { CustomDomainSchema, TeamDomainsSchema } from "../schemas-domains";
import { Gateway, Network } from "../schemas-gateways";
import { addEndpoint, connect, createKey, fill } from "../test/endpoint";
import { ACME } from "../test/fake-oauth-api";
import { fakeProvider } from "../test/fake-provider";
import { fakeSaas } from "../test/fake-saas";
import { readReply } from "../test/read-reply";
import { replyShapes } from "../test/reply-shapes";
import { request } from "../test/request";
import { signIn } from "../test/sign-in";
import { uniqueEmail } from "../test/unique-email";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());
vi.mock("../services/cloudflare-saas", async () =>
  (await import("../test/fake-saas")).fakeSaasModule(),
);

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const json = (res: Response): Promise<unknown> => res.json();
const db = () => createDb(env);
const gatewayList = z.tuple([Gateway], Gateway);

/** Owner with a team. */
async function setup() {
  const owner = await signIn(uniqueEmail("dom"), "Dana", "Domains");
  const { createdTeam: team } = await readReply(
    await request("/api/onboarding", { method: "POST", as: owner.as }),
    replyShapes.onboarding,
  );
  const base = `/api/teams/${team.id}/domains`;
  const view = async () => readReply(await request(base, { as: owner.as }), TeamDomainsSchema);
  async function addDomain(hostname: string): Promise<z.output<typeof CustomDomainSchema>> {
    const reply = await request(base, { method: "POST", as: owner.as, json: { hostname } });
    expect(reply.status).toBe(201);
    return readReply(reply, CustomDomainSchema);
  }
  return { owner, team, base, view, addDomain };
}

/** Adds a plain member to the team (no invitation round trip). */
async function addMember(teamId: string) {
  const member = await signIn(uniqueEmail("dommember"), "Mo", "Member");
  const me = await readReply(await request("/api/me", { as: member.as }), MeSchema);
  await db()
    .insert(teamMembers)
    .values({ teamId, userId: me.user.id, role: "member", joinedAt: now() });
  return member;
}

/** Team with a connected integration and a gateway key. */
async function connected() {
  const ctx = await setup();
  const connection = await readReply(
    await request(`/api/teams/${ctx.team.id}/connections`, {
      method: "POST",
      as: ctx.owner.as,
      json: { name: "Acme" },
    }),
    ConnectionRecordSchema,
  );
  const base = `/api/teams/${ctx.team.id}/connections/${connection.id}`;
  const fixture = { ...ctx, base, connection };
  await fill(fixture);
  await connect(fixture);
  const { integration, ebase: ibase } = await addEndpoint(fixture);
  const { key } = await createKey(fixture);
  return { ...ctx, connection, integration, ibase, key };
}

describe("team domain", () => {
  it("gives every new team a random team domain", async () => {
    const { view } = await setup();
    const v = await view();
    expect(v.slug).toMatch(/^[0-9a-z]{8}$/);
    expect(v).toMatchObject({
      teamHost: `${v.slug}.localhost`,
      primaryHost: `${v.slug}.localhost`,
      gatewayOrigin: `http://${v.slug}.localhost:5188`,
      cnameTarget: "edge.example.test",
      maxCustomDomains: 5,
      customDomains: [],
    });
  });

  it("lets admins change the label; checks format, reserved names and other teams", async () => {
    const a = await setup();
    const b = await setup();
    const bSlug = (await b.view()).slug;
    const change = (slug: string): Promise<Response> =>
      request(`${a.base}/slug`, { method: "PATCH", as: a.owner.as, json: { slug } });

    expect((await change("x")).status).toBe(400);
    expect(await json(await change("www"))).toEqual({
      error: { code: "invalid_request", message: "This name is reserved" },
    });
    expect((await change("TEST-RESERVED")).status).toBe(400);
    expect((await change(bSlug)).status).toBe(409);
    expect(
      await json(await request(`${a.base}/slug-check?slug=${bSlug}`, { as: a.owner.as })),
    ).toEqual({ slug: bSlug, available: false, reason: "Already taken" });

    const wanted = `acme-1`;
    expect(
      await json(
        await request(`${a.base}/slug-check?slug=${wanted.toUpperCase()}`, { as: a.owner.as }),
      ),
    ).toEqual({ slug: wanted, available: true, reason: null });
    const res = await change(` ${wanted.toUpperCase()} `);
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ slug: wanted, teamHost: `${wanted}.localhost` });

    const events = await readReply(
      await request(`/api/teams/${a.team.id}/activity`, { as: a.owner.as }),
      ActivityPageSchema,
    );
    expect(events.events[0]).toMatchObject({
      action: "domain.slug_changed",
      metadata: { to: wanted },
    });
  });

  it("lets members read domains but not change them", async () => {
    const ctx = await setup();
    const member = await addMember(ctx.team.id);
    expect((await request(ctx.base, { as: member.as })).status).toBe(200);
    expect(
      (
        await request(`${ctx.base}/slug`, {
          method: "PATCH",
          as: member.as,
          json: { slug: "member-try" },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(ctx.base, {
          method: "POST",
          as: member.as,
          json: { hostname: "api.member.com" },
        })
      ).status,
    ).toBe(403);
  });
});

describe("custom domains", () => {
  it("adds a domain as pending, then becomes active and primary", async () => {
    const ctx = await setup();
    const host = `api1.acme.com`;
    const added = await request(ctx.base, {
      method: "POST",
      as: ctx.owner.as,
      json: { hostname: `https://${host.toUpperCase()}/` },
    });
    expect(added.status).toBe(201);
    const domain = await readReply(added, CustomDomainSchema);
    expect(domain).toMatchObject({
      hostname: host,
      status: "pending",
      sslStatus: "pending_validation",
      isPrimary: false,
      errors: [],
    });

    expect(
      (await request(`${ctx.base}/${domain.id}/primary`, { method: "POST", as: ctx.owner.as }))
        .status,
    ).toBe(409);

    fakeSaas.activate(host);
    const checked = await json(
      await request(`${ctx.base}/${domain.id}/check`, { method: "POST", as: ctx.owner.as }),
    );
    expect(checked).toMatchObject({ status: "active", sslStatus: "active" });

    const primary = await json(
      await request(`${ctx.base}/${domain.id}/primary`, { method: "POST", as: ctx.owner.as }),
    );
    expect(primary).toMatchObject({ primaryHost: host, gatewayOrigin: `http://${host}:5188` });

    const cleared = await readReply(
      await request(`${ctx.base}/primary`, { method: "DELETE", as: ctx.owner.as }),
      TeamDomainsSchema,
    );
    expect(cleared.primaryHost).toBe(cleared.teamHost);
  });

  it("rejects bad, own, duplicate and too many domains", async () => {
    const ctx = await setup();
    const other = await setup();
    const add = (c: typeof ctx, hostname: string): Promise<Response> =>
      request(c.base, { method: "POST", as: c.owner.as, json: { hostname } });

    expect((await add(ctx, "acme.com")).status).toBe(400);
    expect((await add(ctx, "x.edge.example.test")).status).toBe(400);
    expect((await add(ctx, "team.localhost")).status).toBe(400);

    const taken = `taken1.acme.com`;
    expect((await add(ctx, taken)).status).toBe(201);
    expect((await add(other, taken)).status).toBe(409);

    for (let i = 1; i < 5; i++) expect((await add(ctx, `d${i}-1.acme.com`)).status).toBe(201);
    expect(await json(await add(ctx, `d6-1.acme.com`))).toEqual({
      error: { code: "conflict", message: "A team can have up to 5 custom domains" },
    });
  });

  it("removes a domain from Cloudflare and the team", async () => {
    const ctx = await setup();
    const host = `gone1.acme.com`;
    const domain = await ctx.addDomain(host);
    expect([...fakeSaas.hostnames.values()].some((h) => h.hostname === host)).toBe(true);
    expect(
      (await request(`${ctx.base}/${domain.id}`, { method: "DELETE", as: ctx.owner.as })).status,
    ).toBe(200);
    expect([...fakeSaas.hostnames.values()].some((h) => h.hostname === host)).toBe(false);
    expect((await ctx.view()).customDomains).toEqual([]);
  });

  it("releases the team's domains in Cloudflare when the team is deleted", async () => {
    const ctx = await setup();
    const host = `bye1.acme.com`;
    await request(ctx.base, { method: "POST", as: ctx.owner.as, json: { hostname: host } });
    expect(
      (await request(`/api/teams/${ctx.team.id}`, { method: "DELETE", as: ctx.owner.as })).status,
    ).toBe(200);
    expect([...fakeSaas.hostnames.values()].some((h) => h.hostname === host)).toBe(false);
  });

  it("hourly job activates pending domains and expires ones older than 7 days", async () => {
    const ctx = await setup();
    const ready = await ctx.addDomain("ready1.acme.com");
    const stale = await ctx.addDomain("stale1.acme.com");
    fakeSaas.activate(`ready1.acme.com`);
    await db()
      .update(teamDomains)
      .set({ createdAt: now() - 8 * DAY })
      .where(eq(teamDomains.id, stale.id));

    // Imported after request() reset the module registry, so it sees the mocked Cloudflare client.
    const { checkPendingDomains } = await import("../gateway/domain-cron");
    const summary = await checkPendingDomains(env);
    expect(summary.active).toBeGreaterThanOrEqual(1);
    expect(summary.expired).toBeGreaterThanOrEqual(1);
    const byId = new Map((await ctx.view()).customDomains.map((domain) => [domain.id, domain]));
    expect(byId.get(ready.id)?.status).toBe("active");
    expect(byId.get(stale.id)).toMatchObject({
      status: "failed",
      errors: [expect.stringMatching(/7 days/)],
    });

    // A failed domain can be added again (here by another team).
    const other = await setup();
    await other.addDomain("stale1.acme.com");
  });
});

describe("router on team hosts", () => {
  it("answers on the team domain and an active custom domain, with the team from the host", async () => {
    const ctx = await connected();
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
    const ctx = await connected();
    const other = await connected();
    const { slug } = await ctx.view();
    const host = `${slug}.localhost`;
    const path = `/${ctx.integration.id}/api/router/me`;

    for (const p of ["/", "/api/me", "/app", `/${ctx.team.id}${path}`]) {
      const res = await request(p, { host, as: ctx.owner.as });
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
    const ctx = await connected();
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
});

describe("multiple gateways", () => {
  it("shares records, filters routes, preserves the old URL and isolates custom domains", async () => {
    const ctx = await connected();
    const as = ctx.owner.as;
    const root = `/api/teams/${ctx.team.id}`;
    const base = `${root}/gateways`;
    const [original] = await readReply(await request(base, { as }), gatewayList);
    const endpointId = ctx.integration.id;
    const [keyId] = original.keyIds;
    expect(original).toMatchObject({ isDefault: true, endpointIds: [endpointId] });
    const create = (name: string) => request(base, { method: "POST", as, json: { name } });
    const secondary = await readReply(await create("Staging"), Gateway);
    expect(secondary).toMatchObject({ isDefault: false, keyIds: [], endpointIds: [] });
    expect((await create("staging")).status).toBe(409);
    const call = async (host: string, path = `/${endpointId}/api/router/me`, key = ctx.key) =>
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
    const scope = `?gatewayId=${secondary.id}`;
    const host = `partner1.acme.com`;
    const post = (path: string) => request(ctx.base + path + scope, { method: "POST", as });
    const domain = await readReply(
      await request(ctx.base + scope, { method: "POST", as, json: { hostname: host } }),
      CustomDomainSchema,
    );
    fakeSaas.activate(host);
    expect((await post(`/${domain.id}/check`)).status).toBe(200);
    expect((await post(`/${domain.id}/primary`)).status).toBe(200);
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
    expect(await call(host)).toBe(200);
    const network = await json(await request(`${base}/network${scope}`, { as }));
    const graph = Network.parse(network);
    expect(graph.gateways).toHaveLength(1);
    expect(network).toHaveProperty("auth", [{ id: ctx.connection.id, name: "Acme" }]);
    expect(JSON.stringify(network)).not.toMatch(/secret456|sgw_|keyHash|keyEnc/);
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
    expect(
      (await request(`${ctx.base}/${domain.id}${scope}`, { method: "DELETE", as })).status,
    ).toBe(200);
  });

  it("rolls back conflicting and foreign assignments and allows identical paths on disjoint gateways", async () => {
    const ctx = await connected();
    const other = await connected();
    const as = ctx.owner.as;
    const root = `/api/teams/${ctx.team.id}`;
    const base = `${root}/gateways`;
    const [original] = await readReply(await request(base, { as }), gatewayList);
    const [foreign] = await readReply(
      await request(`/api/teams/${other.team.id}/gateways`, { as: other.owner.as }),
      gatewayList,
    );
    const id = ctx.integration.id;
    const change = async (path: string, body: unknown): Promise<number> =>
      (await request(path, { method: "PATCH", as, json: body })).status;
    const add = (data: object): Promise<Response> =>
      request(base, { method: "POST", as, json: { name: "New", ...data } });
    expect((await add({ endpointIds: foreign.endpointIds })).status).toBe(400);
    expect((await add({ keyIds: foreign.keyIds })).status).toBe(400);
    expect(await change(`${ctx.ibase}/gateways`, { gatewayIds: [foreign.id] })).toBe(400);
    expect(await change(`${base}/${foreign.id}`, { name: "X" })).toBe(404);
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
    expect(await change(ctx.ibase, { routePath: "/same" })).toBe(200);
    const extra = await add({ endpointIds: [id], keyIds: original.keyIds });
    const second = await readReply(extra, Gateway);
    expect(await change(`${ctx.ibase}/gateways`, { gatewayIds: [second.id] })).toBe(200);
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
    expect(created.id).toBeTruthy();
    expect(
      await change(`${base}/${second.id}`, { name: "Bad", endpointIds: [id, created.id] }),
    ).toBe(409);
    const list = await readReply(await request(base, { as }), gatewayList);
    expect(list).toHaveLength(2);
    expect(list[1]).toMatchObject({ name: "New", endpointIds: [id] });
    expect(list[0].endpointIds).toEqual([created.id]);

    const scoped = await readReply(
      await request(`${root}/keys`, {
        method: "POST",
        as,
        json: { name: "Scoped", integrationId: id, expiresAt: now() + DAY },
      }),
      CreatedKeySchema,
    );
    expect(
      await change(`${root}/keys/${scoped.record.id}/gateways`, {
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
  });
});
