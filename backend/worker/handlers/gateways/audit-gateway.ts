import type { Context } from "hono";

import { recordAudit } from "../../services/audit";
import type { AppEnv } from "../../types";

/** Record a gateway or domain change for the acting user and team. */
export const auditGateway = async (
  c: Context<AppEnv>,
  {
    action,
    targetId,
    metadata,
  }: { action: string; targetId: string; metadata: Record<string, unknown> },
): Promise<void> =>
  recordAudit(c.var.db, {
    teamId: c.var.team.id,
    actorUserId: c.var.user.id,
    action,
    targetId,
    metadata,
  });
