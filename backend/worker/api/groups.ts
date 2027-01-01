import { createRoute } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as g from "../schemas-groups";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

// ── Path groups ──────────────────────────────────────────────────────────────

export const listGroups = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/groups",
  tags: ["Path groups"],
  summary: "Path groups (rules that fold paths such as /task/8841/dessert into one route)",
  ...access("member"),
  request: { params: fields.TeamParams },
  responses: {
    200: json(g.GroupListSchema, "Groups, oldest first (the first match wins)"),
    ...errors(...session, 404),
  },
});

export const createGroup = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/groups",
  tags: ["Path groups"],
  summary: "Create a path group (admin); optionally regroup retained traffic",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(g.CreateGroupBody) },
  responses: { 201: json(g.GroupSchema, "Created"), ...errors(400, ...session, 404, 409) },
});

export const deleteGroup = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/groups/{groupId}",
  tags: ["Path groups"],
  summary: "Remove a path group (admin); its paths return to automatic grouping",
  ...access("admin"),
  request: { params: g.GroupParams },
  responses: { 200: json(s.Ok, "Removed"), ...errors(...session, 404) },
});

export const previewGroup = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/groups/preview",
  tags: ["Path groups"],
  summary:
    "Preview a rule against recent traffic: matches, non-matches and overlaps. Saves nothing",
  ...access("member"),
  request: { params: fields.TeamParams, ...body(g.PreviewGroupBody) },
  responses: { 200: json(g.GroupPreviewSchema, "Preview"), ...errors(400, ...session, 404) },
});

export const suggestGroup = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/groups/suggest",
  tags: ["Path groups"],
  summary:
    "Draft a rule from 3 to 5 sample paths, or from a description with AI (admin). Saves nothing; review the draft with preview",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(g.SuggestGroupBody) },
  responses: {
    200: json(g.GroupSuggestionSchema, "Draft"),
    ...errors(400, ...session, 404, 502, 503),
  },
});
