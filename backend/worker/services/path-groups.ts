import { and, asc, eq } from "drizzle-orm";

import type { Db } from "../../db/client";
import { pathGroups } from "../../db/schema";
import type { PathGroupRow } from "../../db/schema";
import { badRequest, conflict, notFound } from "../lib/errors";
import { newId } from "../lib/ids";
import {
  compileRule,
  learnPositions,
  MAX_RULES_PER_TEAM,
  previewRule,
  validateName,
} from "../lib/path-groups";
import type { GroupRule, Preview, RuleDef, RuleKind, RuleMethod } from "../lib/path-groups";
import { requirePresent } from "../lib/require-present";
import { DAY, now } from "../lib/time";
import { runSql } from "./analytics";
import type { AnalyticsEnv } from "./analytics";
import { STAT_ROW_LIMIT } from "./analytics-apis";
import type { StatRow } from "./analytics-apis";
import { apiStatsSql } from "./analytics-sql";
import type { AnalyticsRange } from "./analytics-sql";

export type PathGroupDto = Omit<PathGroupRow, "teamId" | "method"> & { method: RuleMethod };

export const toRule = (row: PathGroupRow): GroupRule => ({
  id: row.id,
  name: row.name,
  method: row.method as RuleMethod,
  kind: row.kind,
  pattern: row.pattern,
  appliesFrom: row.appliesFrom,
});

export const toGroupDto = ({ teamId: _team, method, ...rest }: PathGroupRow): PathGroupDto => ({
  ...rest,
  method: method as RuleMethod,
});

/** Oldest first: the first rule that matches a path wins. */
export async function listPathGroups(db: Db, teamId: string): Promise<PathGroupRow[]> {
  return db
    .select()
    .from(pathGroups)
    .where(eq(pathGroups.teamId, teamId))
    .orderBy(asc(pathGroups.createdAt), asc(pathGroups.id));
}

/** Reads the one rule a request body describes (pattern or regex) and checks that it is supported. */
export function ruleFromBody(body: {
  method: RuleMethod;
  pattern?: string | undefined;
  regex?: string | undefined;
}): RuleDef {
  const kind: RuleKind = body.regex === undefined ? "pattern" : "regex";
  const pattern = (body.regex ?? body.pattern ?? "").trim();
  const compiled = compileRule({ kind, pattern });
  if (!compiled.ok) throw badRequest(compiled.error);
  return { method: body.method, kind, pattern };
}

export async function createPathGroup(
  db: Db,
  input: {
    teamId: string;
    createdBy: string;
    name: string;
    rule: RuleDef;
    regroupDays?: number | undefined;
  },
): Promise<PathGroupRow> {
  const nameError = validateName(input.name);
  if (nameError) throw badRequest(nameError);
  const existing = await listPathGroups(db, input.teamId);
  if (existing.length >= MAX_RULES_PER_TEAM) {
    throw conflict(`A team can have at most ${MAX_RULES_PER_TEAM} groups. Remove one first.`);
  }
  if (
    existing.some(
      (g) =>
        g.method === input.rule.method &&
        g.kind === input.rule.kind &&
        g.pattern === input.rule.pattern,
    )
  ) {
    throw conflict("A group with this method and pattern already exists");
  }
  const createdAt = now();
  const [row] = await db
    .insert(pathGroups)
    .values({
      id: newId("pg"),
      teamId: input.teamId,
      name: input.name.trim(),
      method: input.rule.method,
      kind: input.rule.kind,
      pattern: input.rule.pattern,
      appliesFrom: input.regroupDays ? createdAt - input.regroupDays * DAY : createdAt,
      createdBy: input.createdBy,
      createdAt,
    })
    .returning();
  return requirePresent(row, "new group");
}

export async function deletePathGroup(
  db: Db,
  teamId: string,
  groupId: string,
): Promise<PathGroupRow> {
  const [row] = await db
    .delete(pathGroups)
    .where(and(eq(pathGroups.id, groupId), eq(pathGroups.teamId, teamId)))
    .returning();
  if (!row) throw notFound("Group");
  return row;
}

export type GroupPreview = Preview & { available: boolean; days: number; truncated: boolean };

const rangeForDays = (days: number): AnalyticsRange =>
  days <= 1 ? "24h" : days <= 7 ? "7d" : "30d";

/** What a rule would group in recent traffic, from the raw paths seen in the retained window. */
export async function previewPathGroup(
  env: AnalyticsEnv,
  db: Db,
  teamId: string,
  def: RuleDef,
  days: number,
  fetcher: typeof fetch = fetch,
): Promise<GroupPreview> {
  const [{ available, rows }, existing] = await Promise.all([
    runSql<StatRow>(env, apiStatsSql({ teamId }, rangeForDays(days), STAT_ROW_LIMIT), fetcher),
    listPathGroups(db, teamId),
  ]);
  const raw = rows.map((r) => ({
    method: r.method,
    path: r.path || "/",
    requests: Number(r.requests),
  }));
  const preview = previewRule(
    def,
    raw,
    existing.map(toRule),
    learnPositions(raw.map((r) => r.path)),
  );
  return { ...preview, available, days, truncated: rows.length >= STAT_ROW_LIMIT };
}
