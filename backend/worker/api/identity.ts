import { createRoute, z } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as identity from "../schemas-identity";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

export const usersList = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/users",
  tags: ["Users"],
  summary: "Profiles in recent activity order. Search within each page and follow next until null.",
  ...access("member"),
  request: { params: fields.TeamParams, query: identity.listQuery },
  responses: { 200: json(identity.directory, "Success"), ...errors(400, ...session, 404, 409) },
});

export const usersGet = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/users/{profileId}",
  tags: ["Users"],
  summary:
    "Profile and usage. Activity pages have 25 requests. Omit section for the complete profile with the latest 100 matching requests.",
  ...access("member"),
  request: { params: identity.params, query: identity.filters },
  responses: {
    200: json(
      identity.detail
        .partial()
        .extend({ days: z.number(), next: z.number().nullable().optional() }),
      "Selected profile data or complete detail",
    ),
    ...errors(400, ...session, 404, 409),
  },
});

export const usersDelete = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/users/{profileId}",
  tags: ["Users"],
  summary: "Erase a profile and its retained activity (admin)",
  ...access("admin"),
  request: { params: identity.params },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const usersRetention = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/users",
  tags: ["Users"],
  summary: "Set team profile retention and purge older observations (admin)",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(identity.retention) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const identityGet = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/integrations/{integrationId}/identity",
  tags: ["Users"],
  summary: "Endpoint identity mapping and change history (admin)",
  ...access("admin"),
  request: { params: fields.IntegrationParams },
  responses: { 200: json(identity.settings, "Success"), ...errors(400, ...session, 404, 409) },
});

export const identitySet = createRoute({
  method: "put",
  path: "/api/teams/{teamId}/integrations/{integrationId}/identity",
  tags: ["Users"],
  summary: "Replace an endpoint identity rule with revision check (admin)",
  ...access("admin"),
  request: { params: fields.IntegrationParams, ...body(identity.save) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const identityPreview = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/integrations/{integrationId}/identity/preview",
  tags: ["Users"],
  summary: "Validate a mapping against a redacted example (admin)",
  ...access("admin"),
  request: { params: fields.IntegrationParams, ...body(identity.preview) },
  responses: { 200: json(identity.sample, "Success"), ...errors(400, ...session, 404, 409) },
});
