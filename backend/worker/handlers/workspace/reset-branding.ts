import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/workspace";
import type { AppEnv } from "../../types";
import { replaceLogo } from "./replace-logo";

/** Restore stock branding and remove the custom logo. */
export const resetBranding: RouteHandler<typeof routes.resetBranding, AppEnv> = async (c) =>
  replaceLogo(c, { action: "branding.reset", file: null });
