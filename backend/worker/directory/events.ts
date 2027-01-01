import { and, eq, lt, or, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { createDb } from "../../db/client";
import {
  connections,
  integrations,
  gatewayKeys,
  gatewayReceipts,
  identityRules,
  identityHints,
  userRequests,
  profileFields,
} from "../../db/schema";
import { getCipher } from "../lib/cipher";
import { labels } from "../schemas-identity";
import type { collectIdentity } from "../services/identity";
import type { Bindings } from "../types";

export type Activity = {
  teamId: string;
  endpointId: string;
  gatewayId: string;
  keyId: string;
  connectionId: string | null;
  at: number;
  status: number;
  ms: number;
  identity?: Awaited<ReturnType<typeof collectIdentity>>;
};
export type GatewayEvent = { kind: "activity"; id: string; data: string };
const activity = z.strictObject({
  teamId: z.string().regex(/^tm_[a-z0-9]{16}$/),
  endpointId: z.string().regex(/^in_[a-z0-9]{16}$/),
  gatewayId: z.string().regex(/^gw_[a-z0-9]{16}$/),
  keyId: z.string().regex(/^gk_[a-z0-9]{16}$/),
  connectionId: z
    .string()
    .regex(/^(cn|in)_[a-z0-9]{16}$/)
    .nullable(),
  at: z.int().positive(),
  ms: z.int().nonnegative(),
  status: z.int().min(100).max(599),
  identity: z
    .strictObject({
      revision: z.int().nonnegative(),
      hints: z.array(z.string().max(200)).max(16),
      profile: z
        .strictObject({
          profileId: z.string().regex(/^usr_[a-f0-9]{64}$/),
          route: z.string().max(1024),
          records: z
            .array(
              z.object({
                field: z.enum(labels),
                source: z.string().max(200),
                valueEnc: z.string().max(4096),
              }),
            )
            .max(5),
        })
        .nullable(),
    })
    .optional(),
});

// No raw path, key material, request headers, tokens or bodies in the schema.
// Use a purpose tag inside authenticated encryption to bind data to the event id.
export async function eventFor(env: Bindings, id: string, input: Activity): Promise<GatewayEvent> {
  const safe = activity.parse(input);
  const data = await (await getCipher(env)).encrypt(JSON.stringify(["activity-v1", id, safe]));
  return { kind: "activity", id, data };
}

export async function applyEvent(env: Bindings, event: GatewayEvent) {
  if (
    event.kind !== "activity" ||
    !/^[a-z0-9]{12}$/.test(event.id) ||
    typeof event.data !== "string" ||
    event.data.length > 32_000
  ) {
    throw new Error("Unexpected event");
  }
  const [purpose, id, input] = JSON.parse(await (await getCipher(env)).decrypt(event.data));
  if (purpose !== "activity-v1" || id !== event.id) throw new Error("Mismatched gateway event");
  const { teamId, endpointId, gatewayId, keyId, connectionId, at, identity, ms, status } =
    activity.parse(input);
  if (at < Date.now() - 30 * 86_400_000 || at > Date.now() + 60_000) {
    throw new Error("Invalid event time");
  }

  // The unique receipt serializes duplicate deliveries. A rollback also releases the receipt.
  await createDb(env).transaction(async (tx) => {
    const claimed = await tx
      .insert(gatewayReceipts)
      .values({ id, received: Date.now() })
      .onConflictDoNothing()
      .returning();
    if (claimed.length === 0) return;
    const touch = (
      table: typeof gatewayKeys | typeof integrations | typeof connections,
      row: string,
    ) =>
      tx
        .update(table)
        .set({ lastUsedAt: at })
        .where(
          and(
            eq(table.teamId, teamId),
            eq(table.id, row),
            or(isNull(table.lastUsedAt), lt(table.lastUsedAt, at)),
          ),
        );
    await touch(gatewayKeys, keyId);
    await touch(integrations, endpointId);
    if (connectionId) await touch(connections, connectionId);
    if (!identity) return;
    const valid = await tx
      .select({ id: identityRules.endpointId })
      .from(identityRules)
      .innerJoin(integrations, eq(integrations.id, identityRules.endpointId))
      .where(
        and(
          eq(integrations.teamId, teamId),
          eq(identityRules.teamId, teamId),
          eq(identityRules.endpointId, endpointId),
          eq(identityRules.revision, identity.revision),
          eq(integrations.logRequests, true),
        ),
      )
      .for("share");
    if (valid.length === 0) return;
    if (identity.hints.length > 0) {
      await tx
        .insert(identityHints)
        .values(
          [...new Set(identity.hints)]
            .sort()
            .map((path) => ({ endpointId, revision: identity.revision, path, count: 1, seen: at })),
        )
        .onConflictDoUpdate({
          target: [identityHints.endpointId, identityHints.revision, identityHints.path],
          set: {
            count: sql`case when identity_hints.seen < excluded.seen-86400000 then 1 else least(identity_hints.count+1,1000000) end`,
            seen: sql`greatest(identity_hints.seen,excluded.seen)`,
          },
        });
    }
    if (!identity.profile) return;
    const { profileId, route, records } = identity.profile;
    await tx
      .insert(userRequests)
      .values({ teamId, profileId, requestId: id, endpointId, gatewayId, at, route, status, ms })
      .onConflictDoNothing();
    if (records.length > 0) {
      await tx
        .insert(profileFields)
        .values(records.map((record) => ({ ...record, teamId, profileId, endpointId, at })))
        .onConflictDoUpdate({
          target: [
            profileFields.teamId,
            profileFields.profileId,
            profileFields.endpointId,
            profileFields.field,
          ],
          set: {
            source: sql`excluded.source`,
            valueEnc: sql`excluded.value_enc`,
            at: sql`excluded.at`,
          },
          setWhere: sql`excluded.at >= profile_fields.at`,
        });
    }
  });
}
