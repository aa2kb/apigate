import type { RouteHandler } from "@hono/zod-openapi";
import type { Context } from "hono";

import type { TeamDomain } from "../../db/schema";
import type * as routes from "../api/domains";
import { blockedDomains } from "../gateway/blocked-domains";
import { hostOrigin } from "../lib/host-origin";
import { recordAudit } from "../services/audit";
import { saasClient } from "../services/cloudflare-saas";
import { getGateway } from "../services/gateways";
import * as domains from "../services/team-domains";
import { teamHost } from "../services/team-gateway";
import * as slugs from "../services/team-slugs";
import type { AppEnv } from "../types";

export const customDomainDto = (d: TeamDomain) => ({
  id: d.id,
  hostname: d.hostname,
  status: d.status,
  sslStatus: d.sslStatus,
  errors: d.errors ?? [],
  isPrimary: d.isPrimary,
  createdAt: d.createdAt,
  checkedAt: d.checkedAt,
});

const current = (c: Context<AppEnv>) =>
  getGateway(c.var.db, c.var.team.id, c.req.query("gatewayId"));

async function domainsView(c: Context<AppEnv>) {
  const { db, team } = c.var;
  const [gateway, all] = await Promise.all([current(c), domains.listDomains(db, team.id)]);
  const host = teamHost(gateway.slug, c.env.GATEWAY_BASE_DOMAIN);
  const owned = all.filter((d) => d.gatewayId === gateway.id);
  const primaryHost = owned.find((d) => d.isPrimary && d.status === "active")?.hostname ?? host;
  return {
    nextAllowedAt: slugs.nextAllowedAt(gateway.slugChangedAt),
    slug: gateway.slug,
    teamHost: host,
    primaryHost,
    gatewayOrigin: hostOrigin(c.env.PUBLIC_URL, primaryHost),
    cnameTarget: c.env.SAAS_CNAME_TARGET,
    maxCustomDomains: domains.MAX_CUSTOM_DOMAINS - (all.length - owned.length),
    customDomains: owned.map(customDomainDto),
  };
}

const audit = (
  c: Context<AppEnv>,
  action: string,
  targetId: string,
  metadata: Record<string, unknown>,
): Promise<void> =>
  recordAudit(c.var.db, {
    teamId: c.var.team.id,
    actorUserId: c.var.user.id,
    action,
    targetId,
    metadata,
  });

export const domainAddress: RouteHandler<typeof routes.domainAddress, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const [gateway, primary] = await Promise.all([
    current(c),
    domains.primaryDomain(db, team.id, c.req.valid("query").gatewayId),
  ]);
  const host = teamHost(gateway.slug, c.env.GATEWAY_BASE_DOMAIN);
  return c.json(
    {
      nextAllowedAt: slugs.nextAllowedAt(gateway.slugChangedAt),
      gatewayOrigin: hostOrigin(c.env.PUBLIC_URL, primary?.hostname ?? host),
      slug: gateway.slug,
      teamHost: host,
    },
    200,
  );
};

export const customDomains: RouteHandler<typeof routes.customDomains, AppEnv> = async (c) => {
  const { teamHost, primaryHost, cnameTarget, maxCustomDomains, customDomains } =
    await domainsView(c);
  return c.json({ teamHost, primaryHost, cnameTarget, maxCustomDomains, customDomains }, 200);
};

export const listDomains: RouteHandler<typeof routes.listDomains, AppEnv> = async (c) =>
  c.json(await domainsView(c), 200);

export const checkSlug: RouteHandler<typeof routes.checkSlug, AppEnv> = async (c) =>
  c.json(
    await slugs.checkSlug(
      c.var.db,
      c.req.valid("query").slug,
      c.var.team.id,
      (await current(c)).id,
    ),
    200,
  );

export const changeSlug: RouteHandler<typeof routes.changeSlug, AppEnv> = async (c) => {
  const { db } = c.var;
  const gateway = await current(c);
  const slug = c.req.valid("json").slug.toLowerCase();
  const { retryAt, changed } = await slugs.changeSlug(db, gateway, slug);
  if (retryAt) {
    c.header("Retry-After", String(Math.max(1, Math.ceil((retryAt - Date.now()) / 1000))));
    return c.json(
      {
        error: {
          code: "slug_cooldown" as const,
          message: "This address can change once every 24 hours.",
          nextAllowedAt: retryAt,
        },
      },
      429,
    );
  }
  if (changed) await audit(c, "domain.slug_changed", gateway.id, { from: gateway.slug, to: slug });
  return c.json(await domainsView(c), 200);
};

export const addDomain: RouteHandler<typeof routes.addDomain, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const row = await domains.addDomain(
    db,
    saasClient(c.env),
    team,
    c.req.valid("json").hostname,
    blockedDomains(c.env),
    (await current(c)).id,
  );
  await audit(c, "domain.added", row.id, { hostname: row.hostname });
  return c.json(customDomainDto(row), 201);
};

export const checkDomain: RouteHandler<typeof routes.checkDomain, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const domain = await domains.getDomain(
    db,
    team.id,
    c.req.valid("param").domainId,
    (await current(c)).id,
  );
  return c.json(customDomainDto(await domains.refreshDomain(db, saasClient(c.env), domain)), 200);
};

export const setPrimaryDomain: RouteHandler<typeof routes.setPrimaryDomain, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const domain = await domains.setPrimary(
    db,
    team.id,
    c.req.valid("param").domainId,
    (await current(c)).id,
  );
  await audit(c, "domain.primary_set", domain.id, { hostname: domain.hostname });
  return c.json(await domainsView(c), 200);
};

export const clearPrimaryDomain: RouteHandler<typeof routes.clearPrimaryDomain, AppEnv> = async (
  c,
) => {
  const { db, team } = c.var;
  const gateway = await current(c);
  await domains.clearPrimary(db, team.id, gateway.id);
  await audit(c, "domain.primary_cleared", gateway.id, {});
  return c.json(await domainsView(c), 200);
};

export const removeDomain: RouteHandler<typeof routes.removeDomain, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const domain = await domains.getDomain(
    db,
    team.id,
    c.req.valid("param").domainId,
    (await current(c)).id,
  );
  await domains.removeDomain(db, saasClient(c.env), domain);
  await audit(c, "domain.removed", domain.id, { hostname: domain.hostname });
  return c.json({ ok: true as const }, 200);
};
