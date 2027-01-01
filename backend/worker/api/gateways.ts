import { createRoute, z } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as account from "../schemas-account";
import * as analytics from "../schemas-analytics";
import * as w from "../schemas-gateways";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

// ── Gateway keys ─────────────────────────────────────────────────────────────

export const listGateways = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/gateways",
  tags: ["Gateways"],
  summary: "List gateways and their endpoint and key assignments",
  ...access("member"),
  request: { params: fields.TeamParams },
  responses: { 200: json(z.array(w.Gateway), "Success"), ...errors(400, ...session, 404, 409) },
});

export const gatewayNetwork = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/gateways/network",
  tags: ["Gateways"],
  summary: "Key, gateway, endpoint and upstream authentication relationships",
  ...access("member"),
  request: { params: fields.TeamParams, query: analytics.GatewayQuery },
  responses: { 200: json(w.Network, "Success"), ...errors(400, ...session, 404, 409) },
});

export const createGateway = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/gateways",
  tags: ["Gateways"],
  summary: "Create a gateway with optional assignments",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(w.Create) },
  responses: { 201: json(w.Gateway, "Success"), ...errors(400, ...session, 404, 409) },
});

export const updateGateway = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/gateways/{gatewayId}",
  tags: ["Gateways"],
  summary: "Rename a gateway or replace the supplied assignments",
  ...access("admin"),
  request: { params: w.Params, ...body(w.Update) },
  responses: { 200: json(w.Gateway, "Success"), ...errors(400, ...session, 404, 409) },
});

export const assignEndpoint = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/integrations/{integrationId}/gateways",
  tags: ["Gateways"],
  summary: "Replace the gateways serving an endpoint",
  ...access("admin"),
  request: { params: fields.IntegrationParams, ...body(w.Assign) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const assignKey = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/keys/{keyId}/gateways",
  tags: ["Gateways"],
  summary: "Replace the gateways accepting a key without changing its scope",
  ...access("admin"),
  request: { params: fields.KeyParams, ...body(w.Assign) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const listKeys = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/keys",
  tags: ["Gateway keys"],
  summary: "Gateway keys (prefix, scope, last used)",
  ...access("member"),
  request: { params: fields.TeamParams },
  responses: { 200: json(z.array(s.GatewayKeySchema), "Keys"), ...errors(...session, 404) },
});

export const createKey = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/keys",
  tags: ["Gateway keys"],
  summary: "Create a key for all integrations or one (admin); the secret is returned once",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(account.CreateKeyBody) },
  responses: { 201: json(s.CreatedKeySchema, "Created"), ...errors(400, ...session, 404) },
});

export const revealKey = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/keys/{keyId}/reveal",
  tags: ["Gateway keys"],
  summary: "Full key for copying (admin; keys created since copy support)",
  ...access("admin"),
  request: { params: fields.KeyParams },
  responses: { 200: json(account.RevealedKeySchema, "Key"), ...errors(...session, 404) },
});

export const deleteKey = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/keys/{keyId}",
  tags: ["Gateway keys"],
  summary: "Delete; calls with it fail at once (admin)",
  ...access("admin"),
  request: { params: fields.KeyParams },
  responses: { 200: json(s.Ok, "Deleted"), ...errors(...session, 404) },
});
