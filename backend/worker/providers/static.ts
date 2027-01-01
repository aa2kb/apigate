import type { Connection } from "../../db/schema";
import { isProtectedHeader } from "../lib/transform";

/**
 * Reusable origin credentials that need no sign-in: an API key in a custom header, a Bearer token or Basic authentication.
 * They live in the `connections` table next to OAuth connections: the secret is encrypted in `client_secret_enc`
 * (the Basic user name in `client_id`), the custom header name and the allowed destination are in `provider_config`.
 */
export const STATIC_PROVIDERS = ["api_key", "bearer", "basic"] as const;
export type StaticProvider = (typeof STATIC_PROVIDERS)[number];

export const PROVIDER_LABELS: Record<string, string> = {
  oauth2: "OAuth",
  api_key: "API key in a header",
  bearer: "Bearer token",
  basic: "Basic authentication",
};

export function isStaticProvider(provider: string): provider is StaticProvider {
  return (STATIC_PROVIDERS as readonly string[]).includes(provider);
}

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;

/** What is missing or wrong for a static connection (null when it is complete). */
export function staticProblem(
  c:
    | Pick<Connection, "provider" | "clientId" | "clientSecretEnc" | "providerConfig">
    | {
        provider: string;
        clientId?: string | null;
        clientSecretEnc?: string | null;
        providerConfig?: Record<string, string> | null;
      },
): string | null {
  if (!isStaticProvider(c.provider)) return null;
  const config = c.providerConfig ?? {};
  if (!config.apiBaseUrl) return "Set the destination this credential is allowed for.";
  if (c.provider === "api_key") {
    const name = config.headerName ?? "";
    if (!name) return "Set the header name for the API key.";
    if (!HEADER_NAME.test(name) || name.length > 128) {
      return `"${name}" is not a valid header name.`;
    }
    if (isProtectedHeader(name, "request")) {
      return `${name} is a protected gateway or transport header. Choose another header name, or use Bearer or Basic for Authorization.`;
    }
  }
  if (c.provider === "basic") {
    if (!c.clientId) return "Enter the user name.";
    if (c.clientId.includes(":")) return "The user name can't contain a colon.";
  }
  if (!c.clientSecretEnc) {
    return c.provider === "basic"
      ? "Enter the password."
      : c.provider === "bearer"
        ? "Enter the token."
        : "Enter the API key.";
  }
  return null;
}

/** Header the credential is sent in (lower case). */
export function credentialHeader(
  c: Pick<Connection, "provider" | "providerConfig">,
): string | null {
  if (c.provider === "api_key") return c.providerConfig?.headerName?.toLowerCase() ?? null;
  if (isStaticProvider(c.provider)) return "authorization";
  if (c.provider === "oauth2") {
    return c.providerConfig?.apiKeyHeader?.trim().toLowerCase() || "authorization";
  }
  return null;
}

/** Sets the credential on the request headers; overwrites whatever the caller or a rule put there. */
export function signStatic(
  provider: StaticProvider,
  headers: Headers,
  credential: { username: string | null; secret: string; headerName: string | null },
): void {
  if (provider === "api_key") headers.set(credential.headerName ?? "x-api-key", credential.secret);
  else if (provider === "bearer") headers.set("authorization", `Bearer ${credential.secret}`);
  else {
    const bytes = new TextEncoder().encode(`${credential.username ?? ""}:${credential.secret}`);
    headers.set("authorization", `Basic ${btoa(String.fromCharCode(...bytes))}`);
  }
}
