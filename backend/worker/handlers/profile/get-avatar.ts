import type { Context } from "hono";

import { apiError } from "../../lib/errors";
import { isAvatarKey } from "../../services/avatar-files";
import type { AppEnv } from "../../types";

/** Serve an immutable public avatar by its versioned key. */
export async function getAvatar(c: Context<AppEnv>): Promise<Response> {
  const key = `${c.req.param("userId")}/${c.req.param("file")}`;
  const object = isAvatarKey(key) ? await c.env.AVATARS.get(key) : null;
  if (!object) return c.json(apiError("not_found", "Photo not found"), 404);
  const headers = new Headers({ "x-content-type-options": "nosniff", etag: object.httpEtag });
  object.writeHttpMetadata(headers);
  return new Response(object.body, { headers });
}
