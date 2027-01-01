import type { Connection } from "../../db/schema";
import { isStaticProvider } from "./static-provider";

/** Header the credential is sent in (lower case). */
export function credentialHeader(
  connection: Pick<Connection, "provider" | "providerConfig">,
): string | null {
  const { provider, providerConfig } = connection;
  const { headerName, apiKeyHeader } = providerConfig ?? {};
  if (provider === "api_key") return headerName?.toLowerCase() ?? null;
  if (isStaticProvider(provider)) return "authorization";
  if (provider !== "oauth2") return null;
  const own = apiKeyHeader?.trim().toLowerCase();
  return own === undefined || own === "" ? "authorization" : own;
}
