import type { SQL } from "drizzle-orm";
import { eq, lt, and, desc } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { AuditEvent } from "../../../db/schema";
import { auditEvents, users, integrations } from "../../../db/schema";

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
  query: ActivityQuery = {},
): Promise<{ events: ActivityView[]; nextBefore: number | null }> {
  const limit = Math.min(Math.max(query.limit ?? ACTIVITY_PAGE, 1), 100);
  const filters: SQL[] = [eq(auditEvents.teamId, teamId)];
  if (query.integrationId) filters.push(eq(auditEvents.integrationId, query.integrationId));
  if (query.before !== undefined && query.before !== 0) {
    filters.push(lt(auditEvents.createdAt, query.before));
  }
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

function toActor(user: typeof users.$inferSelect): ActivityActor {
  return {
    id: user.id,
    name: [user.firstName, user.lastName].filter(Boolean).join(" "),
    email: user.email,
    image: user.imageUrl,
  };
}
