import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/groups";
import { MAX_RULES_PER_TEAM } from "../../lib/path-groups/model";
import { listPathGroups } from "../../services/path-groups";
import { toGroupDto } from "../../services/path-groups/to-group-dto";
import type { AppEnv } from "../../types";

/** List team path groups together with the maximum allowed count. */
export const listGroups: RouteHandler<typeof routes.listGroups, AppEnv> = async (c) => {
  const rows = await listPathGroups(c.var.db, c.var.team.id);
  return c.json({ groups: rows.map((row) => toGroupDto(row)), limit: MAX_RULES_PER_TEAM }, 200);
};
