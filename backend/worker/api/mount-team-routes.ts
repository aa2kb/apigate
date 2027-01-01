import type { OpenAPIHono } from "@hono/zod-openapi";
import { timing } from "hono/timing";

import * as activity from "../handlers/activity";
import * as members from "../handlers/members";
import * as teams from "../handlers/teams";
import * as workspace from "../handlers/workspace";
import type { AppEnv } from "../types";
import * as activityRoutes from "./activity";
import * as membersRoutes from "./members";
import * as teamsRoutes from "./teams";
import * as workspaceRoutes from "./workspace";

/** Registers the team routes in request matching order. */
export function mountTeamRoutes(app: OpenAPIHono<AppEnv>): void {
  app.openapi(teamsRoutes.listTeams, teams.listTeams);
  app.openapi(teamsRoutes.createTeam, teams.createTeam);
  app.openapi(teamsRoutes.getTeam, teams.getTeam);
  app.openapi(teamsRoutes.renameTeam, teams.renameTeam);
  app.openapi(teamsRoutes.deleteTeam, teams.deleteTeam);
  app.openapi(activityRoutes.listActivity, activity.listActivity);
  app.openapi(workspaceRoutes.getBranding, workspace.getBranding);
  app.openapi(workspaceRoutes.setBranding, workspace.setBranding);
  app.openapi(workspaceRoutes.resetBranding, workspace.resetBranding);
  app.openapi(workspaceRoutes.uploadLogo, workspace.uploadLogo);
  app.openapi(workspaceRoutes.deleteLogo, workspace.deleteLogo);
  app.openapi(workspaceRoutes.publicBranding, workspace.publicBranding);
  app.openapi(workspaceRoutes.resourceSharing, workspace.resourceSharing);
  app.openAPIRegistry.registerPath(workspaceRoutes.logoDoc);
  app.get("/api/logos/:file", timing(), workspace.logo);
  app.openapi(membersRoutes.listMembers, members.listMembers);
  app.openapi(membersRoutes.changeMemberRole, members.changeMemberRole);
  app.openapi(membersRoutes.removeMember, members.removeMember);
  app.openapi(membersRoutes.listTeamInvitations, members.listTeamInvitations);
  app.openapi(membersRoutes.inviteMember, members.inviteMember);
  app.openapi(membersRoutes.revokeInvitation, members.revokeInvitation);
}
