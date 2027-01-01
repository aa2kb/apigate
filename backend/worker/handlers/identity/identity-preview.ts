import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/identity";
import { getIdentitySettings } from "../../services/identity-rule";
import { checkRule } from "../../services/identity-rule/check-rule";
import type { AppEnv } from "../../types";

/** Check a proposed rule against the current settings without saving it. */
export const identityPreview: RouteHandler<typeof routes.identityPreview, AppEnv> = async (c) =>
  c.json(
    await checkRule(
      c.req.valid("json").rule,
      await getIdentitySettings(c.var.db, c.var.team.id, c.req.valid("param").integrationId),
    ),
    200,
  );
