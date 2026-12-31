/** Server bindings are optional for the offline demo. */
import { defineEnv, string } from "void/env";

export default defineEnv({
  /** Clerk secret key: verifies session tokens (docs/auth.md). */
  CLERK_SECRET_KEY: string().optional(),
  CLERK_WEBHOOK_SIGNING_SECRET: string().optional(),
  /** Optional Clerk PEM public key: verifies session tokens without fetching the JWKS. */
  CLERK_JWT_KEY: string().optional(),
  /** 32-byte base64 key that encrypts API secrets and OAuth tokens. */
  TOKEN_ENCRYPTION_KEY: string().optional(),
  /** Read-only Account Analytics token for the Analytics Engine SQL API (production only). */
  CF_ANALYTICS_TOKEN: string().optional(),
  /** OpenAI key for path-group drafts (docs/path-groups.md). Unset = the AI draft answers ai_unavailable. */
  OPENAI_API_KEY: string().optional(),
  /** Custom Hostnames token for Cloudflare for SaaS (production only). */
  CF_SAAS_TOKEN: string().optional(),
  /** Clerk publishable key (public, baked into the browser build). */
  VITE_CLERK_PUBLISHABLE_KEY: string(),
});
