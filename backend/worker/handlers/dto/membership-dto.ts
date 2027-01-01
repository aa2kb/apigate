import type { TeamSchema } from "../../schemas";
import type { Membership } from "../../services/teams";
import { teamDto } from "./team-dto";

/** Project a membership into its team response. */
export const membershipDto = (membership: Membership): ReturnType<typeof TeamSchema.parse> =>
  teamDto(membership.team, membership.role);
