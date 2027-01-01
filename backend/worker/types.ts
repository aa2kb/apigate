import type { Db } from "../db/client";
import type { Team, TeamRole, User } from "../db/schema";
import type { GatewayEvent } from "./directory/activity";
import type { IntegrationToken } from "./gateway/integration-token";

/** Bindings and secrets available to the Worker (see wrangler.jsonc + Cloudflare secrets). */
export type Bindings = {
  APIGATE_READ_ONLY?: string;
  HYPERDRIVE: Hyperdrive;
  GATEWAY_KV?: KVNamespace;
  QUEUE_EVENTS?: Queue<GatewayEvent>;
  GATEWAY_EVENTS?: Queue<GatewayEvent>;
  /** Available only when the Worker serves static assets. */
  ASSETS?: Fetcher;
  INTEGRATION_TOKEN: DurableObjectNamespace<IntegrationToken>;
  GATEWAY_ANALYTICS?: AnalyticsEngineDataset;
  /** R2 bucket with profile photos (worker/services/avatars.ts). */
  AVATARS: R2Bucket;
  /** Clerk secret key: fetches the instance JWKS to verify session tokens (docs/auth.md). */
  CLERK_SECRET_KEY?: string;
  CLERK_WEBHOOK_SIGNING_SECRET?: string;
  CLERK_INSTANCE_ID?: string;
  /** Clerk PEM public key: verifies session tokens without a network call (tests set their own). */
  CLERK_JWT_KEY?: string;
  /** Origins allowed in the session token's azp claim, comma-separated (production: https://apigate.dev). */
  CLERK_AUTHORIZED_PARTIES?: string;
  /** Cloudflare Email Service binding and sender address. */
  EMAIL: SendEmail;
  EMAIL_FROM: string;
  /** "log" also logs each delivery attempt without the message or recipient (local dev). */
  EMAIL_DELIVERY?: string;
  /** 32-byte base64 key that encrypts API secrets and OAuth tokens. */
  TOKEN_ENCRYPTION_KEY: string;
  /** Public origin, e.g. https://apigate.dev (callback and router URLs). */
  PUBLIC_URL: string;
  /** Origin of the web app, e.g. https://app.apigate.dev. Unset or empty (local, tests, previews) = PUBLIC_URL. */
  APP_URL?: string;
  /** Account id and a read-only "Account Analytics" token for the Analytics Engine SQL API (production). */
  CF_ACCOUNT_ID?: string;
  CF_ANALYTICS_TOKEN?: string;
  /** OpenAI key for path-group drafts; without it the draft endpoint answers ai_unavailable. */
  OPENAI_API_KEY?: string;
  /** Comma-separated email domains allowed to use the app, e.g. "example.com". Empty = no restriction. */
  ALLOWED_EMAIL_DOMAINS?: string;
  /** Comma-separated individual emails allowed in addition to the domains (test accounts). */
  ALLOWED_EMAILS?: string;
  /** Team gateway domains are {slug}.{GATEWAY_BASE_DOMAIN} (apigate.dev; localhost locally). docs/team-domains.md */
  GATEWAY_BASE_DOMAIN: string;
  /** Hostname customers CNAME their custom domains to (edge.apigate.dev). */
  SAAS_CNAME_TARGET: string;
  /** "simulate" = custom domains become active without Cloudflare (local only). */
  SAAS_MODE?: string;
  /** Zone id of apigate.dev and a token with SSL and Certificates Edit on it (Custom Hostnames API). */
  CF_ZONE_ID?: string;
  CF_SAAS_TOKEN?: string;
  /** "reject" = hosts that are neither the app nor a team get 404 (production). Locally they open the app. */
  UNKNOWN_HOSTS?: string;
};

export type Variables = {
  db: Db;
  user: User;
  team: Team;
  role: TeamRole;
  /** Team of the request's host on a team domain or custom domain (worker/middleware/team-host.ts). */
  hostTeamId?: string;
  hostGatewayId?: string;
  /** Set when the request came in on an endpoint's own route path instead of /{integrationId}/api/router. */
  alias?: { integrationId: string; prefix: string };
};

export type AppEnv = { Bindings: Bindings; Variables: Variables };
