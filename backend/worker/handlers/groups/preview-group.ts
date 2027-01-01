import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/groups";
import { previewPathGroup } from "../../services/path-groups/preview-path-group";
import type { GroupPreview } from "../../services/path-groups/preview-path-group";
import { ruleFromBody } from "../../services/path-groups/rule-from-body";
import type { AppEnv } from "../../types";

/** Preview a path rule against recent traffic without saving it. */
export const previewGroup: RouteHandler<typeof routes.previewGroup, AppEnv> = async (c) => {
  const input = c.req.valid("json");
  const rule = ruleFromBody(input);
  return c.json(
    toPreviewDto(
      await previewPathGroup({ db: c.var.db, env: c.env }, c.var.team.id, {
        rule,
        days: input.days,
      }),
    ),
    200,
  );
};

function toPreviewDto({
  numericHint,
  ...rest
}: GroupPreview): Omit<GroupPreview, "numericHint"> & { numericHint: { regex: string } | null } {
  return { ...rest, numericHint: numericHint ? { regex: numericHint.pattern } : null };
}
