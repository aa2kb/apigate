import { and, asc, count, eq, lt, ne } from "drizzle-orm";

import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import { teamDomains } from "../../db/schema";
import type { Team, TeamDomain } from "../../db/schema";
import { badRequest, conflict, notFound } from "../lib/errors";
import { customHostnameProblem, normalizeHostname } from "../lib/hostnames";
import { defaultGatewayId, newId } from "../lib/ids";
/** Custom domains of a team: add, check, make primary, remove (docs/team-domains.md). */
import { requirePresent } from "../lib/require-present";
import { DAY, now } from "../lib/time";
import type { SaasClient, SaasHostname } from "./cloudflare-saas";
import { removeHostname } from "./remove-hostname";

export const MAX_CUSTOM_DOMAINS = 5;
/** Domains still pending after this long are removed from Cloudflare and marked failed. */
export const PENDING_TTL = 7 * DAY;

export function listDomains(db: Db, teamId: string): Promise<TeamDomain[]> {
  return db.query.teamDomains.findMany({
    where: eq(teamDomains.teamId, teamId),
    orderBy: asc(teamDomains.createdAt),
  });
}

export async function getDomain(
  db: Db,
  teamId: string,
  domainId: string,
  gatewayId = defaultGatewayId(teamId),
): Promise<TeamDomain> {
  const row = await db.query.teamDomains.findFirst({
    where: and(
      eq(teamDomains.gatewayId, gatewayId),
      eq(teamDomains.id, domainId),
      eq(teamDomains.teamId, teamId),
    ),
  });
  if (!row) throw notFound("Domain");
  return row;
}

/** The team whose custom domain this is (any status but failed), or undefined. */
export function findDomainByHost(db: Db, hostname: string) {
  return db.query.teamDomains.findFirst({
    where: and(eq(teamDomains.hostname, hostname), ne(teamDomains.status, "failed")),
    columns: { teamId: true, gatewayId: true },
  });
}

/** Validates the hostname and checks the team's limit and that no team has it yet (a failed entry is replaced). */
async function assertCanAdd(
  db: Db,
  saas: SaasClient,
  teamId: string,
  hostname: string,
  blocked: string[],
): Promise<void> {
  const problem = customHostnameProblem(hostname, blocked);
  if (problem) throw badRequest(problem);
  const existing = await db.query.teamDomains.findFirst({
    where: eq(teamDomains.hostname, hostname),
  });
  if (existing?.status === "failed") await removeDomain(db, saas, existing);
  else if (existing) throw conflict("This domain is already added");
  const [total] = await db
    .select({ n: count() })
    .from(teamDomains)
    .where(eq(teamDomains.teamId, teamId));
  if (requirePresent(total, "domain count").n >= MAX_CUSTOM_DOMAINS) {
    throw conflict(`A team can have up to ${MAX_CUSTOM_DOMAINS} custom domains`);
  }
}

/** Registers the domain in Cloudflare, then stores it. Cloudflare is cleaned up if storing fails. */
export async function addDomain(
  db: Db,
  saas: SaasClient,
  team: Pick<Team, "id">,
  input: string,
  blocked: string[],
  gatewayId = defaultGatewayId(team.id),
): Promise<TeamDomain> {
  const hostname = normalizeHostname(input);
  await assertCanAdd(db, saas, team.id, hostname, blocked);
  const cf = await saas.create(hostname);
  const t = now();
  try {
    const [row] = await db
      .insert(teamDomains)
      .values({
        id: newId("td"),
        gatewayId,
        teamId: team.id,
        hostname,
        cfHostnameId: cf.id,
        ...statusFields(cf, t),
        createdAt: t,
      })
      .returning();
    return requirePresent(row, "new domain");
  } catch (error) {
    await removeHostname(saas, cf.id);
    throw error;
  }
}

function statusFields(cf: SaasHostname, t: number) {
  return {
    status: cf.status,
    sslStatus: cf.sslStatus,
    errors: cf.errors.length > 0 ? cf.errors : null,
    updatedAt: t,
    checkedAt: t,
  };
}

/** Reads the latest status from Cloudflare. A hostname Cloudflare no longer has becomes failed. */
export async function refreshDomain(
  db: Db,
  saas: SaasClient,
  domain: TeamDomain,
): Promise<TeamDomain> {
  const cf = domain.cfHostnameId ? await saas.get(domain.cfHostnameId) : null;
  const fields = cf
    ? statusFields(cf, now())
    : {
        status: "failed" as const,
        sslStatus: null,
        errors: ["Not found in Cloudflare. Remove it and add it again."],
        updatedAt: now(),
        checkedAt: now(),
      };
  const isPrimary = fields.status === "active" ? domain.isPrimary : false;
  const [row] = await db
    .update(teamDomains)
    .set({ ...fields, isPrimary })
    .where(eq(teamDomains.id, domain.id))
    .returning();
  if (!row) throw notFound("Domain");
  return row;
}

/** Makes an active domain the one shown in router URLs; the others stop being primary. */
export async function setPrimary(
  db: Db,
  teamId: string,
  domainId: string,
  gatewayId = defaultGatewayId(teamId),
): Promise<TeamDomain> {
  const domain = await getDomain(db, teamId, domainId, gatewayId);
  if (domain.status !== "active") throw conflict("Only an active domain can be primary");
  const t = now();
  await transaction(db, (tx) => [
    tx
      .update(teamDomains)
      .set({ isPrimary: false, updatedAt: t })
      .where(and(eq(teamDomains.teamId, teamId), eq(teamDomains.gatewayId, gatewayId))),
    tx
      .update(teamDomains)
      .set({ isPrimary: true, updatedAt: t })
      .where(eq(teamDomains.id, domainId)),
  ]);
  return { ...domain, isPrimary: true, updatedAt: t };
}

/** Stops using the custom domain for router URLs (the team domain becomes primary again). */
export async function clearPrimary(
  db: Db,
  teamId: string,
  gatewayId = defaultGatewayId(teamId),
): Promise<void> {
  await db
    .update(teamDomains)
    .set({ isPrimary: false, updatedAt: now() })
    .where(and(eq(teamDomains.teamId, teamId), eq(teamDomains.gatewayId, gatewayId)));
}

/** Removes the domain from Cloudflare and from the team. */
export async function removeDomain(db: Db, saas: SaasClient, domain: TeamDomain): Promise<void> {
  if (domain.cfHostnameId) await saas.remove(domain.cfHostnameId);
  await db.delete(teamDomains).where(eq(teamDomains.id, domain.id));
}

/** Removes every custom domain of a team from Cloudflare (before the team is deleted). */
export async function removeTeamDomains(db: Db, saas: SaasClient, teamId: string): Promise<void> {
  for (const domain of await listDomains(db, teamId)) await removeDomain(db, saas, domain);
}

/** The active primary custom domain, if any. */
export function primaryDomain(db: Db, teamId: string, gatewayId = defaultGatewayId(teamId)) {
  return db.query.teamDomains.findFirst({
    where: and(
      eq(teamDomains.gatewayId, gatewayId),
      eq(teamDomains.teamId, teamId),
      eq(teamDomains.isPrimary, true),
      eq(teamDomains.status, "active"),
    ),
  });
}

/** Pending domains, oldest first (for the hourly check). */
export function listPendingDomains(db: Db, limit = 50): Promise<TeamDomain[]> {
  return db.query.teamDomains.findMany({
    where: eq(teamDomains.status, "pending"),
    orderBy: asc(teamDomains.createdAt),
    limit,
  });
}

/** True when a pending domain is older than PENDING_TTL. */
export function isStale(domain: TeamDomain, at = now()): boolean {
  return domain.status === "pending" && domain.createdAt < at - PENDING_TTL;
}

/** Gives up on a domain that never pointed to us: removed from Cloudflare, kept as failed so the team sees why. */
export async function expireDomain(db: Db, saas: SaasClient, domain: TeamDomain): Promise<void> {
  if (domain.cfHostnameId) await removeHostname(saas, domain.cfHostnameId);
  await db
    .update(teamDomains)
    .set({
      status: "failed",
      cfHostnameId: null,
      isPrimary: false,
      errors: ["The CNAME wasn't found within 7 days. Remove it and add it again."],
      updatedAt: now(),
    })
    .where(and(eq(teamDomains.id, domain.id), lt(teamDomains.createdAt, now() - PENDING_TTL)));
}
