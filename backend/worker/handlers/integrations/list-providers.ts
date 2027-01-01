import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/integrations";
import { listProviders as allProviders } from "../../providers/list-providers";
import type { AppEnv } from "../../types";

/** List the fields required to configure each supported provider. */
export const listProviders: RouteHandler<typeof routes.listProviders, AppEnv> = (c) =>
  c.json(
    allProviders().map((p) => ({ id: p.id, label: p.label, fields: p.fields })),
    200,
  );
