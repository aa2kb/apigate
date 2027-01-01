import { and, eq, sql } from "drizzle-orm";

import type { Db } from "../../db/client";
import {
  identityHints,
  identityRules,
  integrations,
  profileFields,
  userRequests,
} from "../../db/schema";
import type { OpenedActivity } from "./open-event";

type Identity = NonNullable<OpenedActivity["identity"]>;
type Profile = NonNullable<Identity["profile"]>;

/** True while the endpoint still logs requests and still has the rules the activity was made with. */
async function rulesAreCurrent(
  db: Db,
  { teamId, endpointId }: OpenedActivity,
  revision: number,
): Promise<boolean> {
  const valid = await db
    .select({ id: identityRules.endpointId })
    .from(identityRules)
    .innerJoin(integrations, eq(integrations.id, identityRules.endpointId))
    .where(
      and(
        eq(integrations.teamId, teamId),
        eq(identityRules.teamId, teamId),
        eq(identityRules.endpointId, endpointId),
        eq(identityRules.revision, revision),
        eq(integrations.logRequests, true),
      ),
    )
    .for("share");
  return valid.length > 0;
}

async function recordHints(
  db: Db,
  { endpointId, at }: OpenedActivity,
  { hints, revision }: Identity,
): Promise<void> {
  if (hints.length === 0) return;
  await db
    .insert(identityHints)
    .values(
      [...new Set(hints)]
        .toSorted()
        .map((path) => ({ endpointId, revision, path, count: 1, seen: at })),
    )
    .onConflictDoUpdate({
      target: [identityHints.endpointId, identityHints.revision, identityHints.path],
      set: {
        count: sql`case when identity_hints.seen < excluded.seen-86400000 then 1 else least(identity_hints.count+1,1000000) end`,
        seen: sql`greatest(identity_hints.seen,excluded.seen)`,
      },
    });
}

async function recordProfile(
  db: Db,
  requestId: string,
  { activity, profile }: { activity: OpenedActivity; profile: Profile },
): Promise<void> {
  const { teamId, endpointId, gatewayId, at, status, ms } = activity;
  const { profileId, route, records } = profile;
  await db
    .insert(userRequests)
    .values({ teamId, profileId, requestId, endpointId, gatewayId, at, route, status, ms })
    .onConflictDoNothing();
  if (records.length === 0) return;
  await db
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

/** Saves the user details of an activity, unless the endpoint's identity rules have changed since. */
export async function recordIdentity(
  db: Db,
  requestId: string,
  activity: OpenedActivity,
): Promise<void> {
  const { identity } = activity;
  if (!identity) return;
  if (!(await rulesAreCurrent(db, activity, identity.revision))) return;
  await recordHints(db, activity, identity);
  if (identity.profile) await recordProfile(db, requestId, { activity, profile: identity.profile });
}
