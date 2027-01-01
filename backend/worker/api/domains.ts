import { createRoute } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as analytics from "../schemas-analytics";
import * as d from "../schemas-domains";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

// ── Domains (team domain {slug}.apigate.dev + custom domains) ───────────────

export const domainAddress = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/domains/address",
  tags: ["Domains"],
  summary: "Default gateway address and current router origin",
  description:
    "nextAllowedAt is the first time this address can change, in epoch milliseconds, or null when editable.",
  ...access("member", "timed"),
  request: { params: fields.TeamParams, query: analytics.GatewayQuery },
  responses: { 200: json(d.AddressSchema, "Success"), ...errors(400, ...session, 404) },
});

export const customDomains = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/domains/custom",
  tags: ["Domains"],
  summary: "Custom domains, primary host and gateway limit",
  ...access("member", "timed"),
  request: { params: fields.TeamParams, query: analytics.GatewayQuery },
  responses: { 200: json(d.CustomDomainsSchema, "Success"), ...errors(400, ...session, 404) },
});

export const listDomains = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/domains",
  tags: ["Domains"],
  summary: "Team domain, primary host and custom domains with their status",
  ...access("member"),
  request: { params: fields.TeamParams, query: analytics.GatewayQuery },
  responses: { 200: json(d.TeamDomainsSchema, "Domains"), ...errors(...session, 404) },
});

export const checkSlug = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/domains/slug-check",
  tags: ["Domains"],
  summary: "Check syntax, reserved names and availability of a gateway address",
  ...access("admin", "timed"),
  request: { params: fields.TeamParams, query: d.SlugQuery.extend(analytics.GatewayQuery.shape) },
  responses: { 200: json(d.SlugCheckSchema, "Result"), ...errors(400, ...session, 404) },
});

export const changeSlug = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/domains/slug",
  tags: ["Domains"],
  summary: "Change the address once per 24 hours. The old host stops working immediately.",
  description:
    "Check the old and new hosts first. A blocked change returns 429 with Retry-After in seconds and error.nextAllowedAt in epoch milliseconds.",
  ...access("admin", "timed"),
  request: { params: fields.TeamParams, query: analytics.GatewayQuery, ...body(d.SlugBody) },
  responses: {
    200: json(d.TeamDomainsSchema, "Domains"),
    429: {
      ...json(d.CooldownSchema, "Address changed in the last 24 hours"),
      headers: {
        "Retry-After": {
          description: "Seconds until the address can change",
          schema: { type: "integer" },
        },
      },
    },
    ...errors(400, ...session, 404, 409),
  },
});

export const addDomain = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/domains",
  tags: ["Domains"],
  summary: "Add a custom domain (registers it in Cloudflare for SaaS); CNAME it to the cnameTarget",
  ...access("admin"),
  request: { params: fields.TeamParams, query: analytics.GatewayQuery, ...body(d.AddDomainBody) },
  responses: {
    201: json(d.CustomDomainSchema, "Added"),
    ...errors(400, ...session, 404, 409, 502),
  },
});

export const checkDomain = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/domains/{domainId}/check",
  tags: ["Domains"],
  summary: "Refresh a custom domain's status from Cloudflare",
  ...access("admin"),
  request: { params: d.DomainParams, query: analytics.GatewayQuery },
  responses: { 200: json(d.CustomDomainSchema, "Domain"), ...errors(...session, 404, 502) },
});

export const setPrimaryDomain = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/domains/{domainId}/primary",
  tags: ["Domains"],
  summary: "Use this active custom domain in router URLs",
  ...access("admin"),
  request: { params: d.DomainParams, query: analytics.GatewayQuery },
  responses: { 200: json(d.TeamDomainsSchema, "Domains"), ...errors(...session, 404, 409) },
});

export const clearPrimaryDomain = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/domains/primary",
  tags: ["Domains"],
  summary: "Use the team domain in router URLs again",
  ...access("admin"),
  request: { params: fields.TeamParams, query: analytics.GatewayQuery },
  responses: { 200: json(d.TeamDomainsSchema, "Domains"), ...errors(...session, 404) },
});

export const removeDomain = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/domains/{domainId}",
  tags: ["Domains"],
  summary: "Remove a custom domain from Cloudflare and the team",
  ...access("admin"),
  request: { params: d.DomainParams, query: analytics.GatewayQuery },
  responses: { 200: json(s.Ok, "Removed"), ...errors(...session, 404, 502) },
});
