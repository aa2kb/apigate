import type { RouteHandler } from "@hono/zod-openapi";

import { badRequest } from "../lib/errors";
import { inferFromSamples, MAX_RULES_PER_TEAM } from "../lib/path-groups";
import type * as routes from "../routes";
import { runSql } from "../services/analytics";
import { STAT_ROW_LIMIT } from "../services/analytics-apis";
import type { StatRow } from "../services/analytics-apis";
import { apiStatsSql } from "../services/analytics-sql";
import { recordAudit } from "../services/audit";
import { draftFromDescription, maskedRoutes } from "../services/path-group-ai";
import * as groups from "../services/path-groups";
import type { AppEnv } from "../types";

export const listGroups: RouteHandler<typeof routes.listGroups, AppEnv> = async (c) => {
  const rows = await groups.listPathGroups(c.var.db, c.var.team.id);
  return c.json({ groups: rows.map(groups.toGroupDto), limit: MAX_RULES_PER_TEAM }, 200);
};

export const createGroup: RouteHandler<typeof routes.createGroup, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const row = await groups.createPathGroup(db, {
    teamId: team.id,
    createdBy: user.id,
    name: input.name,
    rule: groups.ruleFromBody(input),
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
  return c.json(groups.toGroupDto(row), 201);
};

export const deleteGroup: RouteHandler<typeof routes.deleteGroup, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { groupId } = c.req.valid("param");
  const row = await groups.deletePathGroup(db, team.id, groupId);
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
  const rule = groups.ruleFromBody(input);
  return c.json(
    toPreviewDto(await groups.previewPathGroup(c.env, c.var.db, c.var.team.id, rule, input.days)),
    200,
  );
};

function toPreviewDto({
  numericHint,
  ...rest
}: Awaited<ReturnType<typeof groups.previewPathGroup>>) {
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
  const [{ rows }, existing] = await Promise.all([
    c.env.OPENAI_API_KEY
      ? runSql<StatRow>(c.env, apiStatsSql({ teamId: c.var.team.id }, "7d", STAT_ROW_LIMIT))
      : Promise.resolve({ rows: [] as StatRow[] }),
    groups.listPathGroups(c.var.db, c.var.team.id),
  ]);
  const context = maskedRoutes(
    rows.map((r) => ({ path: r.path || "/" })),
    existing.map(groups.toRule),
  );
  const draft = await draftFromDescription(c.env, description ?? "", context);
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
