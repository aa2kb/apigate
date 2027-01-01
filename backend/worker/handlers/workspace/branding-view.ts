import type { Context } from "hono";

import type { Branding } from "../../schemas-workspace";
import { theme } from "../../services/branding";
import { hasRole } from "../../services/roles";
import type { AppEnv } from "../../types";

/** Combine the team’s branding with the caller’s editing permission. */
export const brandingView = (
  c: Context<AppEnv>,
  row: Parameters<typeof theme>[0],
): ReturnType<typeof Branding.parse> => ({
  ...theme(row),
  can: { edit: hasRole(c.var.role, "admin") },
});
