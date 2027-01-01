import { or, ne, sql } from "drizzle-orm";

import { teamMembers } from "../../../db/schema";

/**
 * SQL guard for a write that takes ownership away: it matches an owner's row only while another owner exists.
 * The team lock ensures the count sees the preceding commit, even for changes to different rows.
 */
export const keepsAnOwner = (teamId: string): ReturnType<typeof or> =>
  or(
    ne(teamMembers.role, "owner"),
    sql`(select count(*) from ${teamMembers} as owners join users as u on owners.user_id = u.id where u.deleted_at is null and owners.team_id = ${teamId} and owners.role = 'owner') > 1`,
  );
