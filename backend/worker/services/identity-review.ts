import { and, asc, eq, gte, lt, sql } from "drizzle-orm";

import { transaction, createDb } from "../../db/client";
import type { Db } from "../../db/client";
import {
  identityHints as hints,
  identityRules as rules,
  identitySettings as prefs,
  integrations,
  profileFields,
  userRequests,
} from "../../db/schema";
import { logFailure } from "../log-failure";
import { labels } from "../schemas-identity";
import type { Rule } from "../schemas-identity";
import type { Bindings } from "../types";
import { writeLog } from "../write-log";
import { recordAudit } from "./audit";
import { candidates } from "./identity";
import { describeField } from "./identity-rule";
import { AI_MODEL } from "./path-group-ai";

export const DAY = 86_400_000;
export async function reviewIdentity(
  db: Db,
  teamId: string,
  time: number,
  key?: string,
  fetcher = fetch,
) {
  const today = Math.floor(time / DAY) * DAY;
  const [claim] = await db
    .insert(prefs)
    .values({ teamId, reviewed: time })
    .onConflictDoUpdate({
      target: prefs.teamId,
      set: { reviewed: time },
      setWhere: lt(prefs.reviewed, today),
    })
    .returning();
  if (!claim) return;
  const endpoints = await db
    .select({ row: rules })
    .from(rules)
    .innerJoin(integrations, eq(integrations.id, rules.endpointId))
    .where(
      and(
        eq(rules.teamId, teamId),
        eq(integrations.logRequests, true),
        sql`(config->>'automatic')::boolean AND (config->>'jwt' IS NOT NULL OR config->>'server' IS NOT NULL)`,
      ),
    )
    .orderBy(asc(rules.reviewed), asc(rules.endpointId))
    .limit(8);
  const batch = await Promise.all(
    endpoints.map(async ({ row }) => {
      const observed = await db
        .select()
        .from(hints)
        .where(
          and(
            eq(hints.endpointId, row.endpointId),
            eq(hints.revision, row.revision),
            gte(hints.seen, time - DAY),
          ),
        );
      const safe = candidates.flatMap((c) => {
        const hit = observed.find((h) => h.path === describeField(c.mapping));
        return hit ? [{ ...c, count: hit.count }] : [];
      });
      return { row, safe };
    }),
  );
  const input = batch.map(({ safe }) =>
    safe.map(({ mapping, count }) => ({ field: describeField(mapping), type: "string", count })),
  );
  let votes: unknown[] = [];
  let status = "No observations";
  if (input.some((e) => e.length)) {
    status = "AI unavailable";
    if (key) {
      try {
        const res = await fetcher("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          signal: AbortSignal.timeout(15_000),
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: AI_MODEL,
            max_completion_tokens: 600,
            response_format: { type: "json_object" },
            store: false,
            messages: [
              {
                role: "system",
                content:
                  'Independently review each array of identity fields. Return JSON {"approved":[[0,1],[]]} with one array of zero-based indices per endpoint for unambiguous first or last name, display name or email only. Never infer IDs or choose between conflicting fields.',
              },
              { role: "user", content: JSON.stringify(input) },
            ],
          }),
        });
        if (!res.ok) throw new Error();
        const answer = await res.json<{ choices: { message: { content: string } }[] }>();
        const parsed = JSON.parse(answer.choices[0]?.message.content ?? "").approved;
        if (
          !Array.isArray(parsed) ||
          parsed.length !== batch.length ||
          !parsed.every((a) => Array.isArray(a) && a.every(Number.isInteger))
        ) {
          throw new Error();
        }
        votes = parsed;
        status = "AI reviewed";
      } catch (error) {
        writeLog({ level: "error", operation: "identity.review.ai", error, traceId: teamId });
      }
    }
  }
  for (const [i, { row, safe }] of batch.entries()) {
    const fields: Rule["fields"] = { ...row.config.fields };
    const changes: string[] = [];
    for (const field of labels) {
      const matches = safe.filter((c) => c.field === field);
      if (matches.length > 1 && fields[field]) {
        delete fields[field];
        changes.push(`Ambiguous · ${field}`);
        continue;
      }
      const [choice] = matches;
      if (!choice || matches.length !== 1 || fields[field]) continue;
      const verified = choice.mapping.from === "jwt" || choice.count >= 5;
      const approved =
        field !== "id" &&
        choice.count >= 3 &&
        Array.isArray(votes[i]) &&
        votes[i].includes(safe.indexOf(choice));
      if (!verified && !approved) continue;
      fields[field] = choice.mapping;
      changes.push(`${verified ? "Automatic" : "AI"} · ${field} ${describeField(choice.mapping)}`);
    }
    const changed = changes.length > 0;
    const updated = await db
      .update(rules)
      .set({
        config: { ...row.config, fields },
        reviewed: time,
        status: safe.length > 0 ? status : "No observations",
        history: changed
          ? [{ by: "Discovery", at: time, details: changes.join(", ") }, ...row.history].slice(
              0,
              20,
            )
          : row.history,
        revision: row.revision + Number(changed),
      })
      .where(
        and(
          eq(rules.teamId, teamId),
          eq(rules.endpointId, row.endpointId),
          eq(rules.revision, row.revision),
        ),
      )
      .returning();
    if (changed && updated.length > 0) {
      await recordAudit(db, {
        teamId,
        integrationId: row.endpointId,
        actorUserId: null,
        action: "identity.discovered",
        metadata: { changes: changes.length },
      });
    }
  }
}
export async function identityMaintenance(env: Bindings, time = Date.now()) {
  const db = createDb(env);
  await transaction(db, (tx) => [
    tx.delete(hints).where(lt(hints.seen, time - DAY)),
    tx
      .delete(userRequests)
      .where(
        sql`at < ${time}::bigint-${DAY}::bigint*coalesce((select days from identity_settings where team_id=user_requests.team_id),7)`,
      ),
    tx
      .delete(profileFields)
      .where(
        sql`at < ${time}::bigint-${DAY}::bigint*coalesce((select days from identity_settings where team_id=profile_fields.team_id),7)`,
      ),
  ]);
  if (new Date(time).getUTCHours() !== 3) return;
  const teams = await db.selectDistinct({ id: rules.teamId }).from(rules);
  for (const t of teams) {
    await reviewIdentity(db, t.id, time, env.OPENAI_API_KEY).catch(
      logFailure({ operation: "identity.review", fallback: undefined, traceId: t.id }),
    );
  }
}
