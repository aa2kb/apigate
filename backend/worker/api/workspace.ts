import { createRoute, z } from "@hono/zod-openapi";
import { timing } from "hono/timing";

import * as fields from "../schema-fields";
import * as workspace from "../schemas-workspace";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

// Workspace branding and sharing.

export const getBranding = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/branding",
  tags: ["Teams"],
  summary: "Read the workspace theme and editing permission",
  ...access("member", "timed"),
  request: { params: fields.TeamParams },
  responses: { 200: json(workspace.Branding, "Current theme"), ...errors(400, ...session, 404) },
});
export const setBranding = createRoute({
  method: "put",
  path: "/api/teams/{teamId}/branding",
  tags: ["Teams"],
  summary: "Save header visibility and colours with 4.5:1 header contrast (admin)",
  ...access("admin", "timed"),
  request: { params: fields.TeamParams, ...body(workspace.ThemeInput) },
  responses: { 200: json(workspace.Branding, "Updated theme"), ...errors(400, ...session, 404) },
});
export const resetBranding = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/branding",
  tags: ["Teams"],
  summary: "Restore stock theme and remove the logo (admin)",
  ...access("admin", "timed"),
  request: { params: fields.TeamParams },
  responses: { 200: json(workspace.Branding, "Stock theme"), ...errors(400, ...session, 404) },
});
const binary = { schema: z.string().openapi({ format: "binary" }) };
const images = { "image/png": binary, "image/webp": binary, "image/svg+xml": binary };
export const uploadLogo = createRoute({
  method: "put",
  path: "/api/teams/{teamId}/branding/logo",
  tags: ["Teams"],
  summary:
    "Upload a static SVG or a transparent PNG or WebP (240 × 64 recommended, under 512 KB, admin)",
  ...access("admin", "timed"),
  request: { params: fields.TeamParams, body: { content: images, required: true } },
  responses: {
    200: json(workspace.Branding, "Theme with new logo"),
    ...errors(400, ...session, 404),
  },
});
export const deleteLogo = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/branding/logo",
  tags: ["Teams"],
  summary: "Remove the workspace logo (admin)",
  ...access("admin", "timed"),
  request: { params: fields.TeamParams },
  responses: {
    200: json(workspace.Branding, "Theme without logo"),
    ...errors(400, ...session, 404),
  },
});
export const publicBranding = createRoute({
  method: "get",
  path: "/api/branding/{brandId}",
  tags: ["Teams"],
  summary: "Public colours and optional header for a branded link",
  middleware: [timing()],
  request: { params: workspace.BrandParams },
  responses: { 200: json(workspace.PublicTheme, "Public theme only"), ...errors(400, 404) },
});
export const logoDoc = createRoute({
  method: "get",
  path: "/api/logos/{file}",
  tags: ["Teams"],
  summary: "Read an active workspace logo by its public file name",
  request: { params: workspace.LogoParams },
  responses: { 200: { description: "Logo image", content: images }, ...errors(404) },
});
export const resourceSharing = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/sharing",
  tags: ["Teams"],
  summary: "Creators and current team viewers for up to 100 list entries",
  description:
    "Reports list visibility only. Key secrets and editing still require admin access. A former creator has no avatar.",
  ...access("member", "timed"),
  request: { params: fields.TeamParams, query: workspace.SharingQuery },
  responses: {
    200: json(workspace.Sharing, "Owners and up to five viewers with the full count"),
    ...errors(400, ...session, 404),
  },
});
