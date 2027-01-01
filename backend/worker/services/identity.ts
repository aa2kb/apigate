import { and, eq, sql } from "drizzle-orm";

import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import { identityHints, identityRules, profileFields, userRequests } from "../../db/schema";
import { collectIdentity } from "./identity/collect-identity";
import type { CollectedIdentity, IdentityReader, Observation } from "./identity/collect-identity";
import type { Incoming } from "./identity/open-sources";

type Profile = NonNullable<CollectedIdentity["profile"]>;

/** Counts the field names seen in a call, per day, for the daily review. */
async function countHints(
  db: Db,
  { endpointId, at }: Observation,
  { hints, revision }: CollectedIdentity,
): Promise<void> {
  if (hints.length === 0) return;
  const rows = hints.map((path) => ({ endpointId, revision, path, seen: at, count: 1 }));
  await db
    .insert(identityHints)
    .values(rows)
    .onConflictDoUpdate({
      target: [identityHints.endpointId, identityHints.revision, identityHints.path],
      set: {
        count: sql`case when identity_hints.seen < excluded.seen-86400000 then 1 else least(identity_hints.count+1,1000000) end`,
        seen: sql`greatest(identity_hints.seen,excluded.seen)`,
      },
    });
}

/** Saves the call under its user, with the newest value of each field. */
async function saveProfile(
  db: Db,
  usage: Observation,
  { profileId, records, route }: Profile,
): Promise<void> {
  const { teamId, endpointId, gatewayId, requestId, at, status, ms } = usage;
  const call = { teamId, profileId, endpointId, gatewayId, requestId, at, route, status, ms };
  await transaction(db, (tx) => [
    tx.insert(userRequests).values(call).onConflictDoNothing(),
    tx
      .insert(profileFields)
      .values(records)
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
      }),
  ]);
}

/** Recognises the user of a call with the rule of its endpoint and saves what it found. */
export async function observeIdentity(
  { db, env }: { db: Db; env: IdentityReader["env"] },
  usage: Observation,
  incoming: Incoming,
): Promise<void> {
  const { teamId, endpointId } = usage;
  const identity = await db.query.identityRules.findFirst({
    where: and(eq(identityRules.endpointId, endpointId), eq(identityRules.teamId, teamId)),
  });
  if (!identity) return;
  const collected = await collectIdentity({ env, identity }, usage, incoming);
  if (!collected) return;
  await countHints(db, usage, collected);
  if (collected.profile) await saveProfile(db, usage, collected.profile);
}
