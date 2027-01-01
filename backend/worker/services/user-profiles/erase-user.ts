import { and, eq } from "drizzle-orm";

import { transaction } from "../../../db/client";
import type { Db } from "../../../db/client";
import { profileFields, userRequests } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import { recordAudit } from "../audit";

/** One profile of a team, and who asks for the change. */
export type ProfileErasure = {
  readonly teamId: string;
  readonly actorUserId: string;
  readonly profileId: string;
};

/** Removes the requests and fields of a user's profile and records who did it. */
export async function eraseUser(db: Db, erasure: ProfileErasure): Promise<void> {
  const { actorUserId, profileId, teamId } = erasure;
  const [removed] = await transaction(db, (tx) => [
    tx
      .delete(userRequests)
      .where(and(eq(userRequests.teamId, teamId), eq(userRequests.profileId, profileId))),
    tx
      .delete(profileFields)
      .where(and(eq(profileFields.teamId, teamId), eq(profileFields.profileId, profileId))),
  ]);
  if ((removed.rowCount ?? 0) === 0) throw notFound("User profile");
  await recordAudit(db, { teamId, actorUserId, action: "users.erased" });
}
