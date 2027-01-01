import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/members";
import * as members from "../../services/members";
import type { AppEnv } from "../../types";

/** List team members for the current workspace. */
export const listMembers: RouteHandler<typeof routes.listMembers, AppEnv> = async (c) =>
  c.json(await members.listMembers(c.var.db, c.var.team.id), 200);
