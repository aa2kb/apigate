import { createRoute, z } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as analytics from "../schemas-analytics";
import * as connectionInput from "../schemas-connections";
import * as endpointInput from "../schemas-integrations";
import * as rules from "../schemas-rules";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

// ── Providers ────────────────────────────────────────────────────────────────

export const listProviders = createRoute({
  method: "get",
  path: "/api/providers",
  tags: ["Authentication"],
  summary: "Supported OAuth providers and their form fields",
  ...access("user"),
  responses: {
    200: json(z.array(connectionInput.ProviderSchema), "Providers"),
    ...errors(...session),
  },
});

// ── Endpoints (the API path is /integrations: an endpoint is an integration in the database and the CLI) ──

export const listIntegrations = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/integrations",
  tags: ["Endpoints"],
  summary: "Endpoints with destination, authentication and settings",
  ...access("member"),
  request: { params: fields.TeamParams },
  responses: { 200: json(z.array(s.IntegrationSchema), "Endpoints"), ...errors(...session, 404) },
});

export const createIntegration = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/integrations",
  tags: ["Endpoints"],
  summary:
    "Create an endpoint from its destination URL (admin). Optionally attach a connected OAuth connection and set the route, timeout, rate limit, browser origins and logging. Returns its router URL.",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(endpointInput.CreateIntegrationBody) },
  responses: { 201: json(s.IntegrationSchema, "Created"), ...errors(400, ...session, 404, 409) },
});

export const getIntegration = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/integrations/{integrationId}",
  tags: ["Endpoints"],
  summary: "Endpoint details",
  ...access("member"),
  request: { params: fields.IntegrationParams },
  responses: { 200: json(s.IntegrationSchema, "Endpoint"), ...errors(...session, 404) },
});

export const integrationAnalytics = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/integrations/{integrationId}/analytics",
  tags: ["Endpoints"],
  summary: "Router traffic per time bucket (Workers Analytics Engine)",
  ...access("member"),
  request: { params: fields.IntegrationParams, query: analytics.AnalyticsQuery },
  responses: {
    200: json(analytics.IntegrationAnalyticsSchema, "Analytics"),
    ...errors(...session, 404),
  },
});

export const updateIntegration = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/integrations/{integrationId}",
  tags: ["Endpoints"],
  summary:
    "Change one endpoint's name, destination, connection or settings (admin). Other endpoints that use the same connection are not affected. A connection must be connected and allowed for the destination (same host) when it is newly attached.",
  ...access("admin"),
  request: { params: fields.IntegrationParams, ...body(endpointInput.UpdateIntegrationBody) },
  responses: { 200: json(s.IntegrationSchema, "Updated"), ...errors(400, ...session, 404, 409) },
});

export const previewTransform = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/integrations/{integrationId}/transform-preview",
  tags: ["Endpoints"],
  summary:
    "Preview request or response rules on a sample, without calling the origin. Credentials are masked",
  ...access("member"),
  request: { params: fields.IntegrationParams, ...body(rules.TransformPreviewBody) },
  responses: {
    200: json(rules.TransformPreviewSchema, "Before and after"),
    ...errors(400, ...session, 404),
  },
});

export const deleteIntegration = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/integrations/{integrationId}",
  tags: ["Endpoints"],
  summary: "Delete the endpoint and its scoped keys (admin). Its connection stays",
  ...access("admin"),
  request: { params: fields.IntegrationParams },
  responses: { 200: json(s.Ok, "Deleted"), ...errors(...session, 404) },
});
