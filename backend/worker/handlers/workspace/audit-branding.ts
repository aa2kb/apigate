import type { Context } from "hono";

import { recordAudit } from "../../services/audit";
import type { AppEnv } from "../../types";

/** Record a branding change by the current user against the team. */
export const auditBranding = async (c: Context<AppEnv>, action: string): Promise<void> =>
  recordAudit(c.var.db, {
    teamId: c.var.team.id,
    actorUserId: c.var.user.id,
    action,
    targetId: c.var.team.id,
  });
