import { and, eq } from "drizzle-orm";

import { teamMembers } from "../../../db/schema";

/** Match one user within the team being modified. */
export const oneMember = (teamId: string, userId: string): ReturnType<typeof and> =>
  and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId));
