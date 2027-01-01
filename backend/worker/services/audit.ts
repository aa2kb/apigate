import { and, desc, eq, lt } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import type { Db } from "../../db/client";
import { auditEvents, integrations, users } from "../../db/schema";
import type { AuditEvent } from "../../db/schema";
import { newId } from "../lib/ids";
import { now } from "../lib/time";

export type ActivitySource = AuditEvent["source"];

export type AuditInput = {
  teamId: string;
  actorUserId: string | null;
  action: string;
  /** Defaults to "user" with an actor, else "system". */
  source?: ActivitySource;
  integrationId?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
};

/** Records one activity event of a team. Never store secrets in metadata. */
export async function recordAudit(db: Db, e: AuditInput): Promise<void> {
  await db.insert(auditEvents).values({
    id: newId("ev"),
    teamId: e.teamId,
    actorUserId: e.actorUserId,
    source: e.source ?? (e.actorUserId ? "user" : "system"),
    action: e.action,
    integrationId: e.integrationId ?? null,
    targetId: e.targetId ?? null,
    metadata: e.metadata ?? null,
    createdAt: now(),
  });
}

export type ActivityActor = { id: string; name: string; email: string; image: string | null };
export type ActivityView = Omit<AuditEvent, "teamId" | "actorUserId"> & {
  actor: ActivityActor | null;
  integrationName: string | null;
};
export type ActivityQuery = {
  integrationId?: string | undefined;
  before?: number | undefined;
  limit?: number | undefined;
};

export const ACTIVITY_PAGE = 50;

/** Activity of a team, newest first; `before` (a createdAt) pages back. */
export async function listActivity(
  db: Db,
  teamId: string,
  q: ActivityQuery = {},
): Promise<{ events: ActivityView[]; nextBefore: number | null }> {
  const limit = Math.min(Math.max(q.limit ?? ACTIVITY_PAGE, 1), 100);
  const filters: SQL[] = [eq(auditEvents.teamId, teamId)];
  if (q.integrationId) filters.push(eq(auditEvents.integrationId, q.integrationId));
  if (q.before) filters.push(lt(auditEvents.createdAt, q.before));
  const rows = await db
    .select({ event: auditEvents, user: users, integrationName: integrations.name })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorUserId))
    .leftJoin(integrations, eq(integrations.id, auditEvents.integrationId))
    .where(and(...filters))
    .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const events = page.map(({ event, user, integrationName }) => {
    const { teamId: _team, actorUserId: _actor, ...rest } = event;
    return {
      ...rest,
      actor: user ? toActor(user) : null,
      integrationName: integrationName ?? null,
    };
  });
  const last = rows.length > limit ? page.at(-1) : undefined;
  return { events, nextBefore: last?.event.createdAt ?? null };
}

function toActor(u: typeof users.$inferSelect): ActivityActor {
  return {
    id: u.id,
    name: [u.firstName, u.lastName].filter(Boolean).join(" "),
    email: u.email,
    image: u.imageUrl,
  };
}
