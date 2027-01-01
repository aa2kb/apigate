import type { Team, TeamRole, User } from "../../db/schema";
import type { InvitationView } from "../services/invitations";
import type { Membership } from "../services/teams";

export const userDto = (u: User) => ({
  id: u.id,
  email: u.email,
  firstName: u.firstName,
  lastName: u.lastName,
  imageUrl: u.imageUrl,
});

export const teamDto = (team: Team, role: TeamRole) => ({
  id: team.id,
  name: team.name,
  isPersonal: team.isPersonal,
  role,
  createdAt: team.createdAt,
});

export const membershipDto = (m: Membership) => teamDto(m.team, m.role);

export const invitationDto = (i: InvitationView) => ({
  id: i.id,
  teamId: i.teamId,
  teamName: i.teamName,
  email: i.email,
  role: i.role,
  invitedByName: i.invitedByName,
  status: i.status,
  createdAt: i.createdAt,
  expiresAt: i.expiresAt,
});
