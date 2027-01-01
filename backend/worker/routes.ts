/**
 * System and gateway routes. The other API areas live in worker/api: method, path, who may call it, request and response.
 * Handlers live in worker/handlers/*; they are bound by worker/app.ts and worker/api/mount-*.ts.
 * Browse it as public docs at /docs (OpenAPI JSON at /api/openapi.json, summary at /llms.txt).
 *
 * Auth:
 *   public      — no auth
 *   signedIn()  — Clerk session token or personal API token apt_… (Authorization: Bearer) + allowed email; loads the users row (docs/auth.md)
 *   teamAccess  — member of {teamId} with at least the given role (member < admin < owner)
 *   gateway key — Authorization: Bearer sgw_… (router only, see worker/gateway/router.ts)
 */
import { createRoute, z } from "@hono/zod-openapi";

import { errors } from "./api/error-responses";
import { json } from "./api/json-response";
import { body } from "./api/request-body";
import { gatewayKeyAuth } from "./docs/security";
import * as fields from "./schema-fields";
import * as s from "./schemas";

// ── Health ───────────────────────────────────────────────────────────────────

const clerkUser = z.looseObject({ id: z.string() });

export const clerkWebhookDoc = createRoute({
  method: "post",
  path: "/api/webhooks/clerk",
  operationId: "clerkWebhook",
  tags: ["System"],
  summary: "Receive signed Clerk user events on the app host",
  description:
    "Clerk only. Requires svix-id, svix-timestamp and svix-signature over the original JSON body. No CLI command.",
  "x-cli": false,
  request: body(
    z.object({
      type: z.enum(["user.created", "user.updated", "user.deleted"]),
      instance_id: z.string(),
      timestamp: z.number(),
      data: clerkUser,
    }),
  ),
  responses: {
    200: json(s.Ok, "Acknowledged"),
    400: { description: "Invalid signature or event" },
    404: { description: "Not the HTTPS app host" },
    413: { description: "Body exceeds 256 KiB" },
    503: { description: "Retry delivery" },
  },
});

export const health = createRoute({
  method: "get",
  path: "/api/health",
  tags: ["System"],
  summary: "Worker and database check",
  responses: {
    200: json(fields.HealthSchema, "Healthy"),
    503: json(fields.HealthSchema, "Database unavailable"),
  },
});

// ── Gateway endpoints (per integration, outside /api) ────────────────────────

export const oauthCallback = createRoute({
  method: "get",
  path: "/{teamId}/{connectionId}/api/callback",
  tags: ["Gateway"],
  summary:
    "OAuth callback (provider redirect). Swaps the authorization code for tokens, then sends the browser to the public completion page.",
  request: { params: fields.ConnectionParams, query: fields.CallbackQuery },
  responses: {
    ...errors(503),
    302: {
      description:
        'Redirect to the public completion page, /connect/done on the app host (?ok=1 once connected). The page shows only "Waiting for connection" or "Connected"; whether sign-in succeeded or failed shows on the original setup page.',
    },
  },
});

/** Documentation only: the router accepts every method (GET, POST, PUT, PATCH, DELETE, …). See worker/gateway/router.ts. */
export const routerDoc = createRoute({
  method: "post",
  path: "/{teamId}/{integrationId}/api/router/{path}",
  tags: ["Gateway"],
  summary:
    "Router: any method. Forwards to {upstreamUrl}/{path}, signed with the connection's access token when the endpoint has one.",
  description:
    "Send `Authorization: Bearer sgw_…` (a gateway key). The gateway removes your Authorization and cookies, adds `Authorization: Bearer <access token>` when the endpoint uses a connection (and the client ID header when `apiKeyHeader` is set), and streams the response back. The endpoint's settings apply: method, timeout (504 when the upstream sends no headers in time), rate limit (429) and browser origins (CORS). On an upstream 401 it refreshes the token once and retries (bodies up to 1 MB).",
  request: {
    params: fields.IntegrationParams.extend({ path: z.string().openapi({ example: "v1/me" }) }),
  },
  security: gatewayKeyAuth,
  responses: {
    200: { description: "Upstream response, unchanged" },
    ...errors(401, 404, 409, 502, 503),
    405: json(s.ErrorSchema, "Error"),
    429: json(s.ErrorSchema, "Error"),
    504: json(s.ErrorSchema, "Error"),
  },
});
