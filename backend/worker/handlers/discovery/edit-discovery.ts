import type { Context, TypedResponse } from "hono";

import { recordAudit } from "../../services/audit";
import type { Edit } from "../../services/discovery/change-decisions";
import { updateDiscovery } from "../../services/discovery/update-discovery";
import type { AppEnv } from "../../types";

/** Apply a discovery edit and record its action and metadata for the team. */
export async function editDiscovery(
  c: Context<AppEnv>,
  input: Edit,
): Promise<Response & TypedResponse<{ ok: true }, 200, "json">> {
  const { db, team, user } = c.var;
  await updateDiscovery({ db, env: c.env }, team.id, input);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    integrationId: "integrationId" in input ? input.integrationId : null,
    ...auditDetails(input),
  });
  return c.json({ ok: true as const }, 200);
}

type AuditDetails = { action: string; metadata: Record<string, unknown> };
function auditDetails(input: Edit): AuditDetails {
  if ("enabled" in input) {
    return { action: "discovery.settings", metadata: { enabled: input.enabled } };
  }
  if ("prefix" in input) return { action: "discovery.created", metadata: { name: input.name } };
  return { action: "discovery.assigned", metadata: { count: input.routeIds.length } };
}
