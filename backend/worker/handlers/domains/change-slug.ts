import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import * as slugs from "../../services/team-slugs";
import type { AppEnv } from "../../types";
import { auditGateway } from "../gateways/audit-gateway";
import { currentGateway } from "./current-gateway";
import { domainsView } from "./domains-view";

/** Rename a gateway while enforcing the cooldown and recording real changes. */
export const changeSlug: RouteHandler<typeof routes.changeSlug, AppEnv> = async (c) => {
  const { db } = c.var;
  const gateway = await currentGateway(c);
  const slug = c.req.valid("json").slug.toLowerCase();
  const { retryAt, changed } = await slugs.changeSlug(db, gateway, slug);
  if (retryAt !== null && retryAt !== 0) {
    const seconds = Math.max(1, Math.ceil((retryAt - Date.now()) / 1000));
    c.header("Retry-After", String(seconds));
    return c.json(
      {
        error: {
          code: "slug_cooldown" as const,
          message: "This address can change once every 24 hours.",
          nextAllowedAt: retryAt,
        },
      },
      429,
    );
  }
  if (changed) {
    await auditGateway(c, {
      action: "domain.slug_changed",
      targetId: gateway.id,
      metadata: { from: gateway.slug, to: slug },
    });
  }
  return c.json(await domainsView(c), 200);
};
