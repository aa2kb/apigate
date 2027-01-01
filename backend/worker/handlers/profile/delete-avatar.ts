import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import { removeAvatar } from "../../services/avatars";
import type { AppEnv } from "../../types";

/** Remove the signed-in user’s profile photo. */
export const deleteAvatar: RouteHandler<typeof routes.deleteAvatar, AppEnv> = async (c) => {
  await removeAvatar(c.env.AVATARS, c.var.db, c.var.user);
  return c.json({ ok: true as const }, 200);
};
