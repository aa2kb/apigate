import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/identity";
import { saveRule } from "../../services/identity-rule/save-rule";
import type { AppEnv } from "../../types";

/** Save the endpoint’s identity rule against the supplied revision. */
export const identitySet: RouteHandler<typeof routes.identitySet, AppEnv> = async (c) => {
  const { revision, rule } = c.req.valid("json");
  await saveRule(
    c.var.db,
    { teamId: c.var.team.id, endpointId: c.req.valid("param").integrationId },
    { by: c.var.user.id, revision, rule },
  );
  return c.json({ ok: true as const }, 200);
};
