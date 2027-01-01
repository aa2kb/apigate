import { createRoute } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as discovery from "../schemas-discovery";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

export const discoverySettings = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/discovery/settings",
  tags: ["API discovery"],
  summary: "Team automatic grouping and last review without traffic metrics",
  ...access("member", "timed"),
  request: { params: fields.TeamParams },
  responses: { 200: json(discovery.grouping, "Success"), ...errors(400, ...session, 404) },
});

export const discoveryGroups = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/discovery/groups",
  tags: ["API discovery"],
  summary: "Endpoint groups and API metrics for the last 24 hours, 25 endpoints per page",
  ...access("member", "timed"),
  request: { params: fields.TeamParams, query: discovery.page },
  responses: { 200: json(discovery.groups, "Success"), ...errors(400, ...session, 404) },
});

export const listDiscovery = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/discovery",
  tags: ["API discovery"],
  summary: "Discovered API groups and routes over the last 24 hours",
  ...access("member"),
  request: { params: fields.TeamParams, query: discovery.scope },
  responses: { 200: json(discovery.report, "Success"), ...errors(400, ...session, 404, 409) },
});

export const setDiscovery = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/discovery",
  tags: ["API discovery"],
  summary: "Pause or resume team-wide automatic grouping (admin)",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(discovery.settings) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const createFamily = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/discovery/groups",
  tags: ["API discovery"],
  summary: "Create an endpoint API group and optionally include matching ungrouped routes (admin)",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(discovery.create) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const assignApis = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/discovery/assign",
  tags: ["API discovery"],
  summary: "Assign up to 100 ungrouped APIs to an endpoint group (admin)",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(discovery.assign) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});
