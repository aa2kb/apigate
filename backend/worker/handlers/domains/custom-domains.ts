import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import type { AppEnv } from "../../types";
import { domainsView } from "./domains-view";

/** Read the custom domain portion of the selected gateway. */
export const customDomains: RouteHandler<typeof routes.customDomains, AppEnv> = async (c) => {
  const {
    teamHost,
    primaryHost,
    cnameTarget,
    maxCustomDomains,
    customDomains: hosts,
  } = await domainsView(c);
  return c.json(
    { teamHost, primaryHost, cnameTarget, maxCustomDomains, customDomains: hosts },
    200,
  );
};
