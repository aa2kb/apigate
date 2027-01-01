import { createRoute, z } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as account from "../schemas-account";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

// ── Teams ────────────────────────────────────────────────────────────────────

export const listTeams = createRoute({
  method: "get",
  path: "/api/teams",
  tags: ["Teams"],
  summary: "Teams I belong to",
  ...access("user"),
  responses: { 200: json(z.array(s.TeamSchema), "Teams"), ...errors(...session) },
});

export const createTeam = createRoute({
  method: "post",
  path: "/api/teams",
  tags: ["Teams"],
  summary: "Create a team (I become owner)",
  ...access("user"),
  request: body(account.TeamNameBody),
  responses: { 201: json(s.TeamSchema, "Created"), ...errors(400, ...session) },
});

export const getTeam = createRoute({
  method: "get",
  path: "/api/teams/{teamId}",
  tags: ["Teams"],
  summary: "Team details",
  ...access("member"),
  request: { params: fields.TeamParams },
  responses: { 200: json(s.TeamSchema, "Team"), ...errors(...session, 404) },
});

export const renameTeam = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}",
  tags: ["Teams"],
  summary: "Rename (admin)",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(account.TeamNameBody) },
  responses: { 200: json(s.TeamSchema, "Renamed"), ...errors(400, ...session, 404) },
});

export const deleteTeam = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}",
  tags: ["Teams"],
  summary: "Delete the team, its integrations and keys (owner)",
  ...access("owner"),
  request: { params: fields.TeamParams },
  responses: { 200: json(s.Ok, "Deleted"), ...errors(...session, 404) },
});
