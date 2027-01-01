import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import { badRequest } from "../../lib/bad-request";
import { AVATAR_MAX_BYTES } from "../../services/avatar-files";
import { saveAvatar } from "../../services/avatars";
import type { AppEnv } from "../../types";

/** Save a WebP, PNG or JPEG avatar after checking its size. */
export const uploadAvatar: RouteHandler<typeof routes.uploadAvatar, AppEnv> = async (c) => {
  if (Number(c.req.header("content-length") ?? 0) > AVATAR_MAX_BYTES) {
    throw badRequest("Photo is larger than 512 KB");
  }
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const imageUrl = await saveAvatar({ bucket: c.env.AVATARS, db: c.var.db }, c.var.user, bytes);
  return c.json({ imageUrl }, 200);
};
