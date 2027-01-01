import type { InvitationSchema } from "../../schemas";
import type { InvitationView } from "../../services/invitations";

/** Select invitation details for a member or an invitee. */
export const invitationDto = (
  invite: InvitationView,
): ReturnType<typeof InvitationSchema.parse> => ({
  id: invite.id,
  teamId: invite.teamId,
  teamName: invite.teamName,
  email: invite.email,
  role: invite.role,
  invitedByName: invite.invitedByName,
  status: invite.status,
  createdAt: invite.createdAt,
  expiresAt: invite.expiresAt,
});
