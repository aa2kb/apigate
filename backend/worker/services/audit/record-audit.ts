import type { Db } from "../../../db/client";
import type { AuditEvent } from "../../../db/schema";
import { auditEvents } from "../../../db/schema";
import { newId } from "../../lib/ids";
import { now } from "../../lib/time";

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
export async function recordAudit(db: Db, event: AuditInput): Promise<void> {
  await db.insert(auditEvents).values({
    id: newId("ev"),
    teamId: event.teamId,
    actorUserId: event.actorUserId,
    source: event.source ?? (event.actorUserId ? "user" : "system"),
    action: event.action,
    integrationId: event.integrationId ?? null,
    targetId: event.targetId ?? null,
    metadata: event.metadata ?? null,
    createdAt: now(),
  });
}
