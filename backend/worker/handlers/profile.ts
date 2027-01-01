import type { RouteHandler } from "@hono/zod-openapi";
import type { Context } from "hono";

import type * as routes from "../api/account";
import { badRequest } from "../lib/bad-request";
import { apiError } from "../lib/errors";
import { AVATAR_MAX_BYTES, isAvatarKey } from "../services/avatar-files";
import { removeAvatar, saveAvatar } from "../services/avatars";
import type { AppEnv } from "../types";

/** PUT /api/me/avatar — body: the image bytes (WebP, PNG or JPEG, up to 512 KB). */
export const uploadAvatar: RouteHandler<typeof routes.uploadAvatar, AppEnv> = async (c) => {
  if (Number(c.req.header("content-length") ?? 0) > AVATAR_MAX_BYTES) {
    throw badRequest("Photo is larger than 512 KB");
  }
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const imageUrl = await saveAvatar(c.env.AVATARS, c.var.db, c.var.user, bytes);
  return c.json({ imageUrl }, 200);
};

/** DELETE /api/me/avatar */
export const deleteAvatar: RouteHandler<typeof routes.deleteAvatar, AppEnv> = async (c) => {
  await removeAvatar(c.env.AVATARS, c.var.db, c.var.user);
  return c.json({ ok: true as const }, 200);
};

/** GET /api/avatars/{userId}/{file} — public; every upload gets a new name, so it caches forever. */
export async function getAvatar(c: Context<AppEnv>): Promise<Response> {
  const key = `${c.req.param("userId")}/${c.req.param("file")}`;
  const object = isAvatarKey(key) ? await c.env.AVATARS.get(key) : null;
  if (!object) return c.json(apiError("not_found", "Photo not found"), 404);
  const headers = new Headers({ "x-content-type-options": "nosniff", etag: object.httpEtag });
  object.writeHttpMetadata(headers);
  return new Response(object.body, { headers });
}
