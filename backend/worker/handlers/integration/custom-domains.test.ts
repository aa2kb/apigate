import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { expect, it as bare, vi } from "vitest";

import { createDb } from "../../../db/client";
import { teamDomains } from "../../../db/schema";
import { DAY, now } from "../../lib/time";
import { CustomDomainSchema, TeamDomainsSchema } from "../../schemas-domains";
import { fakeProvider } from "../../test/fake-provider";
import { fakeSaas } from "../../test/fake-saas";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { domainTeam } from "../test/domain-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
vi.mock("../../services/cloudflare-saas", async () =>
  (await import("../../test/fake-saas")).fakeSaasModule(),
);

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const json = (res: Response): Promise<unknown> => res.json();
const db = (): ReturnType<typeof createDb> => createDb(env);
it("adds a domain as pending, then becomes active and primary", async () => {
  const ctx = await domainTeam();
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
  const ctx = await domainTeam();
  const other = await domainTeam();
  const submitDomain = (c: typeof ctx, hostname: string): Promise<Response> =>
    request(c.base, { method: "POST", as: c.owner.as, json: { hostname } });

  expect((await submitDomain(ctx, "acme.com")).status).toBe(400);
  expect((await submitDomain(ctx, "x.edge.example.test")).status).toBe(400);
  expect((await submitDomain(ctx, "team.localhost")).status).toBe(400);

  const taken = `taken1.acme.com`;
  expect((await submitDomain(ctx, taken)).status).toBe(201);
  expect((await submitDomain(other, taken)).status).toBe(409);

  for (let i = 1; i < 5; i++) {
    expect((await submitDomain(ctx, `d${i}-1.acme.com`)).status).toBe(201);
  }
  expect(await json(await submitDomain(ctx, `d6-1.acme.com`))).toEqual({
    error: { code: "conflict", message: "A team can have up to 5 custom domains" },
  });
});

it("removes a domain from Cloudflare and the team", async () => {
  const ctx = await domainTeam();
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
  const ctx = await domainTeam();
  const host = `bye1.acme.com`;
  await request(ctx.base, { method: "POST", as: ctx.owner.as, json: { hostname: host } });
  expect(
    (await request(`/api/teams/${ctx.team.id}`, { method: "DELETE", as: ctx.owner.as })).status,
  ).toBe(200);
  expect([...fakeSaas.hostnames.values()].some((h) => h.hostname === host)).toBe(false);
});

it("hourly job activates pending domains and expires ones older than 7 days", async () => {
  const ctx = await domainTeam();
  const ready = await ctx.addDomain("ready1.acme.com");
  const stale = await ctx.addDomain("stale1.acme.com");
  fakeSaas.activate(`ready1.acme.com`);
  await db()
    .update(teamDomains)
    .set({ createdAt: now() - 8 * DAY })
    .where(eq(teamDomains.id, stale.id));

  // Imported after request() reset the module registry, so it sees the mocked Cloudflare client.
  const { checkPendingDomains } = await import("../../gateway/domain-cron");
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
  const other = await domainTeam();
  await other.addDomain("stale1.acme.com");
});
