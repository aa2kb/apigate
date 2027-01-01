import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/identity";
import { getCipher } from "../../lib/cipher";
import { userDetail } from "../../services/user-profiles/user-detail";
import type { AppEnv } from "../../types";

/** Read one user’s details and activity for the selected period. */
export const usersGet: RouteHandler<typeof routes.usersGet, AppEnv> = async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(
    await userDetail(
      { db: c.var.db, cipher: await getCipher(c.env), teamId: c.var.team.id },
      c.req.valid("param").profileId,
      c.req.valid("query"),
    ),
    200,
  );
};
