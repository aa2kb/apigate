import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/workspace";
import { randomId } from "../../lib/random-id";
import { logoKey } from "../../services/branding";
import { readLogo } from "../../services/logo-files";
import type { AppEnv } from "../../types";
import { replaceLogo } from "./replace-logo";

/** Validate the uploaded logo and store it under a unique object key. */
export const uploadLogo: RouteHandler<typeof routes.uploadLogo, AppEnv> = async (c) => {
  const { bytes, ext } = await readLogo(c.req.raw);
  const file = `${randomId(32)}.${ext}`;
  await c.env.AVATARS.put(logoKey(file), bytes);
  return replaceLogo(c, { action: "branding.logo_updated", file });
};
