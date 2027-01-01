import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../api/groups";
import { badRequest } from "../lib/bad-request";
import { inferFromSamples } from "../lib/path-groups/infer-from-samples";
import { MAX_RULES_PER_TEAM } from "../lib/path-groups/model";
import { recordAudit } from "../services/audit";
import { draftFromDescription } from "../services/path-group-ai";
import { maskedRoutes } from "../services/path-group-ai/masked-routes";
import { listPathGroups } from "../services/path-groups";
import { createPathGroup } from "../services/path-groups/create-path-group";
import { deletePathGroup } from "../services/path-groups/delete-path-group";
import { getRecentPaths } from "../services/path-groups/get-recent-paths";
import { previewPathGroup } from "../services/path-groups/preview-path-group";
import type { GroupPreview } from "../services/path-groups/preview-path-group";
import { ruleFromBody } from "../services/path-groups/rule-from-body";
import { toGroupDto } from "../services/path-groups/to-group-dto";
import { toRule } from "../services/path-groups/to-rule";
import type { AppEnv } from "../types";

export const listGroups: RouteHandler<typeof routes.listGroups, AppEnv> = async (c) => {
  const rows = await listPathGroups(c.var.db, c.var.team.id);
  return c.json({ groups: rows.map((row) => toGroupDto(row)), limit: MAX_RULES_PER_TEAM }, 200);
};

export const createGroup: RouteHandler<typeof routes.createGroup, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const row = await createPathGroup(db, {
    teamId: team.id,
    createdBy: user.id,
    name: input.name,
    rule: ruleFromBody(input),
    regroupDays: input.regroupDays,
  });
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "group.created",
    targetId: row.id,
    metadata: {
      name: row.name,
      method: row.method,
      pattern: row.pattern,
      regroupDays: input.regroupDays ?? 0,
    },
  });
  return c.json(toGroupDto(row), 201);
};

export const deleteGroup: RouteHandler<typeof routes.deleteGroup, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { groupId } = c.req.valid("param");
  const row = await deletePathGroup(db, team.id, groupId);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "group.deleted",
    targetId: groupId,
    metadata: { name: row.name, pattern: row.pattern },
  });
  return c.json({ ok: true as const }, 200);
};

export const previewGroup: RouteHandler<typeof routes.previewGroup, AppEnv> = async (c) => {
  const input = c.req.valid("json");
  const rule = ruleFromBody(input);
  return c.json(
    toPreviewDto(
      await previewPathGroup({ db: c.var.db, env: c.env }, c.var.team.id, {
        rule,
        days: input.days,
      }),
    ),
    200,
  );
};

function toPreviewDto({ numericHint, ...rest }: GroupPreview) {
  return { ...rest, numericHint: numericHint ? { regex: numericHint.pattern } : null };
}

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
