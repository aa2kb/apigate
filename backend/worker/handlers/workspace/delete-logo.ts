import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/workspace";
import type { AppEnv } from "../../types";
import { replaceLogo } from "./replace-logo";

/** Remove the logo without changing the team’s other theme settings. */
export const deleteLogo: RouteHandler<typeof routes.deleteLogo, AppEnv> = async (c) =>
  replaceLogo(c, { action: "branding.logo_removed", file: null });
