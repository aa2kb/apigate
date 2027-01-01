import { createRoute, z } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as account from "../schemas-account";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

export const listMembers = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/members",
  tags: ["Members"],
  summary: "Members and roles",
  ...access("member"),
  request: { params: fields.TeamParams },
  responses: { 200: json(z.array(s.MemberSchema), "Members"), ...errors(...session, 404) },
});

export const changeMemberRole = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/members/{userId}",
  tags: ["Members"],
  summary: "Change a role (owner); a team keeps at least one owner",
  ...access("owner"),
  request: { params: fields.MemberParams, ...body(account.RoleBody) },
  responses: { 200: json(s.Ok, "Changed"), ...errors(400, ...session, 404, 409) },
});

export const removeMember = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/members/{userId}",
  tags: ["Members"],
  summary:
    "Remove a member (admin; owners only by owners) or leave (yourself); the last owner can't leave",
  ...access("member"),
  request: { params: fields.MemberParams },
  responses: { 200: json(s.Ok, "Removed"), ...errors(...session, 404, 409) },
});

// ── Team invitations ─────────────────────────────────────────────────────────

export const listTeamInvitations = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/invitations",
  tags: ["Members"],
  summary: "Pending invitations (admin)",
  ...access("admin"),
  request: { params: fields.TeamParams },
  responses: { 200: json(z.array(s.InvitationSchema), "Invitations"), ...errors(...session, 404) },
});

export const inviteMember = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/invitations",
  tags: ["Members"],
  summary: "Invite an email (admin); an invitation email is sent.",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(account.InviteBody) },
  responses: { 201: json(s.InvitationSchema, "Invited"), ...errors(400, ...session, 404, 409) },
});

export const revokeInvitation = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/invitations/{invitationId}",
  tags: ["Members"],
  summary: "Revoke (admin)",
  ...access("admin"),
  request: { params: fields.TeamInvitationParams },
  responses: { 200: json(s.Ok, "Revoked"), ...errors(...session, 404, 409) },
});
