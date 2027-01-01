import type { Team, TeamRole } from "../../../db/schema";
import type { TeamSchema } from "../../schemas";

/** Return a team with the viewer’s role. */
export const teamDto = (team: Team, role: TeamRole): ReturnType<typeof TeamSchema.parse> => ({
  id: team.id,
  name: team.name,
  isPersonal: team.isPersonal,
  role,
  createdAt: team.createdAt,
});
