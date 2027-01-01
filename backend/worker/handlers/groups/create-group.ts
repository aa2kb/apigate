import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/groups";
import { recordAudit } from "../../services/audit";
import { createPathGroup } from "../../services/path-groups/create-path-group";
import { ruleFromBody } from "../../services/path-groups/rule-from-body";
import { toGroupDto } from "../../services/path-groups/to-group-dto";
import type { AppEnv } from "../../types";

/** Create a path rule and record its optional traffic regrouping window. */
export const createGroup: RouteHandler<typeof routes.createGroup, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const row = await createPathGroup(db, {
    teamId: team.id,
    createdBy: user.id,
    name: input.name,
    rule: ruleFromBody(input),
    regroupDays: input.regroupDays,
  });
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "group.created",
    targetId: row.id,
    metadata: {
      name: row.name,
      method: row.method,
      pattern: row.pattern,
      regroupDays: input.regroupDays ?? 0,
    },
  });
  return c.json(toGroupDto(row), 201);
};
