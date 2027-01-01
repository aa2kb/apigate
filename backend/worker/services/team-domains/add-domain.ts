import { eq, count } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { teamDomains } from "../../../db/schema";
import type { Team, TeamDomain } from "../../../db/schema";
import { badRequest, conflict } from "../../lib/errors";
import { customHostnameProblem, normalizeHostname } from "../../lib/hostnames";
import { defaultGatewayId, newId } from "../../lib/ids";
import { requirePresent } from "../../lib/require-present";
import { now } from "../../lib/time";
import type { SaasClient } from "../cloudflare-saas";
import { removeHostname } from "../remove-hostname";
import { removeDomain } from "./remove-domain";
import { statusFields } from "./status-fields";

export const MAX_CUSTOM_DOMAINS = 5;

/** Validates the hostname and checks the team's limit and that no team has it yet (a failed entry is replaced). */
async function assertCanAdd(
  db: Db,
  saas: SaasClient,
  { teamId, hostname, blocked }: { teamId: string; hostname: string; blocked: string[] },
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
  {
    team,
    input,
    blocked,
    gatewayId = defaultGatewayId(team.id),
  }: { team: Pick<Team, "id">; input: string; blocked: string[]; gatewayId?: string },
): Promise<TeamDomain> {
  const hostname = normalizeHostname(input);
  await assertCanAdd(db, saas, { teamId: team.id, hostname, blocked });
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
