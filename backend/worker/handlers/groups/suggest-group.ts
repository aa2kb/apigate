import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/groups";
import { badRequest } from "../../lib/bad-request";
import { inferFromSamples } from "../../lib/path-groups/infer-from-samples";
import { draftFromDescription } from "../../services/path-group-ai";
import { maskedRoutes } from "../../services/path-group-ai/masked-routes";
import { listPathGroups } from "../../services/path-groups";
import { getRecentPaths } from "../../services/path-groups/get-recent-paths";
import { toRule } from "../../services/path-groups/to-rule";
import type { AppEnv } from "../../types";

/** Infer a pattern from samples or draft a rule using masked routes. */
export const suggestGroup: RouteHandler<typeof routes.suggestGroup, AppEnv> = async (c) => {
  const { samples, description } = c.req.valid("json");
  if (samples) {
    const draft = inferFromSamples(samples);
    if (!draft.ok) throw badRequest(draft.error);
    return c.json(
      {
        source: "samples" as const,
        name: null,
        method: "ANY" as const,
        pattern: draft.pattern,
        segments: draft.segments,
      },
      200,
    );
  }
  const [{ paths }, existing] = await Promise.all([
    c.env.OPENAI_API_KEY ? getRecentPaths(c.env, c.var.team.id, "7d") : { paths: [] },
    listPathGroups(c.var.db, c.var.team.id),
  ]);
  const context = maskedRoutes(
    paths,
    existing.map((row) => toRule(row)),
  );
  const draft = await draftFromDescription(
    { apiKey: c.env.OPENAI_API_KEY },
    description ?? "",
    context,
  );
  return c.json(
    {
      source: "ai" as const,
      name: draft.name,
      method: draft.method,
      pattern: draft.pattern,
      segments: null,
    },
    200,
  );
};
