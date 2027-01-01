import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/identity";
import { getCipher } from "../../lib/cipher";
import { listUsers } from "../../services/user-profiles";
import type { AppEnv } from "../../types";

/** List observed users within the current team without caching identifying data. */
export const usersList: RouteHandler<typeof routes.usersList, AppEnv> = async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(
    await listUsers(
      { db: c.var.db, cipher: await getCipher(c.env), teamId: c.var.team.id },
      c.req.valid("query"),
    ),
    200,
  );
};
