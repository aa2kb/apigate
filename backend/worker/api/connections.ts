import { createRoute, z } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as connectionInput from "../schemas-connections";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

// ── Authentication: OAuth connections shared by endpoints ────────────────────

export const listConnections = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/connections",
  tags: ["Authentication"],
  summary: "OAuth connections with status, allowed host, scope and the endpoints that use each",
  ...access("member"),
  request: { params: fields.TeamParams },
  responses: {
    200: json(z.array(s.ConnectionRecordSchema), "Connections"),
    ...errors(...session, 404),
  },
});

export const createConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections",
  tags: ["Authentication"],
  summary:
    "Create an OAuth connection (admin): client ID and secret, authorize and token URLs, the allowed upstream URL and scope. Then authorize it. Returns its callback URL (register it at the provider).",
  ...access("admin"),
  request: { params: fields.TeamParams, ...body(connectionInput.CreateConnectionBody) },
  responses: {
    201: json(
      s.ConnectionRecordSchema,
      "Created (draft until the credentials are complete, then ready)",
    ),
    ...errors(400, ...session, 404),
  },
});

export const getConnectionRecord = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/connections/{connectionId}",
  tags: ["Authentication"],
  summary: "Connection details with the endpoints that use it",
  ...access("member"),
  request: { params: fields.ConnectionParams },
  responses: { 200: json(s.ConnectionRecordSchema, "Connection"), ...errors(...session, 404) },
});

export const updateConnection = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/connections/{connectionId}",
  tags: ["Authentication"],
  summary:
    "Set name, client ID/secret and API settings (admin). Changing credentials or settings disconnects every endpoint that uses it; changing a URL or client authentication without the client secret removes the saved secret. The allowed host can't change while endpoints use another host.",
  ...access("admin"),
  request: { params: fields.ConnectionParams, ...body(connectionInput.UpdateConnectionBody) },
  responses: {
    200: json(s.UpdateConnectionResult, "Updated"),
    ...errors(400, ...session, 404, 409),
  },
});

export const deleteConnection = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/connections/{connectionId}",
  tags: ["Authentication"],
  summary: "Delete the connection and its tokens (admin). Refused while endpoints use it",
  ...access("admin"),
  request: { params: fields.ConnectionParams },
  responses: { 200: json(s.Ok, "Deleted"), ...errors(...session, 404, 409) },
});

export const authorizeConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections/{connectionId}/authorize",
  tags: ["Authentication"],
  summary:
    "Start the OAuth sign-in (admin): returns the provider's authorize URL (valid 30 minutes). Open it on any device and approve; the newest link wins. Signing in again reauthorizes every endpoint that uses the connection.",
  ...access("admin"),
  request: { params: fields.ConnectionParams },
  responses: {
    200: json(connectionInput.AuthorizeSchema, "Authorize URL"),
    ...errors(400, ...session, 404),
  },
});

export const getSignInStatus = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/connections/{connectionId}/status",
  tags: ["Authentication"],
  summary:
    "Where the newest OAuth sign-in stands (admin): none, waiting, connected, failed or expired. Poll it while the sign-in is open on any device",
  ...access("admin"),
  request: { params: fields.ConnectionParams },
  responses: { 200: json(s.SignInStatusSchema, "Sign-in status"), ...errors(...session, 404) },
});

export const testConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections/{connectionId}/test",
  tags: ["Authentication"],
  summary:
    'Call the provider\'s "who am I" path (settings: testPath, under the allowed upstream URL) with the stored token',
  ...access("member"),
  request: { params: fields.ConnectionParams },
  responses: {
    200: json(connectionInput.TestResultSchema, "Upstream result"),
    ...errors(...session, 404, 409, 502),
  },
});

export const refreshConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections/{connectionId}/refresh",
  tags: ["Authentication"],
  summary: "Refresh the token now (admin)",
  ...access("admin"),
  request: { params: fields.ConnectionParams },
  responses: {
    200: json(s.ConnectionRecordSchema, "Refreshed"),
    ...errors(...session, 404, 409, 502),
  },
});

export const disconnectConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections/{connectionId}/disconnect",
  tags: ["Authentication"],
  summary:
    "Delete the tokens; status back to ready (admin). Endpoints that use it stop working until it is authorized again",
  ...access("admin"),
  request: { params: fields.ConnectionParams },
  responses: { 200: json(s.ConnectionRecordSchema, "Disconnected"), ...errors(...session, 404) },
});
