import { isProtectedHeader } from "../lib/transform/protected-header";
import { isStaticProvider } from "./static-provider";
import type { StaticProvider } from "./static-provider";

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
const MAX_HEADER_NAME = 128;

const MISSING_SECRET: Readonly<Record<StaticProvider, string>> = {
  basic: "Enter the password.",
  bearer: "Enter the token.",
  api_key: "Enter the API key.",
};

/** The settings of a connection as far as they were filled in. */
type StaticSettings = {
  provider: string;
  clientId?: string | null;
  clientSecretEnc?: string | null;
  providerConfig?: Record<string, string> | null;
};

function headerNameProblem(name: string): string | null {
  if (!name) return "Set the header name for the API key.";
  if (!HEADER_NAME.test(name) || name.length > MAX_HEADER_NAME) {
    return `"${name}" is not a valid header name.`;
  }
  if (isProtectedHeader(name, "request")) {
    return `${name} is a protected gateway or transport header. Choose another header name, or use Bearer or Basic for Authorization.`;
  }
  return null;
}

function userNameProblem(userName: string | null | undefined): string | null {
  if (!userName) return "Enter the user name.";
  return userName.includes(":") ? "The user name can't contain a colon." : null;
}

/** What is missing or wrong for a static connection (null when it is complete). */
export function staticProblem(settings: StaticSettings): string | null {
  const { provider, clientId, clientSecretEnc } = settings;
  if (!isStaticProvider(provider)) return null;
  const config = settings.providerConfig ?? {};
  if (!config.apiBaseUrl) return "Set the destination this credential is allowed for.";
  if (provider === "api_key") {
    const problem = headerNameProblem(config.headerName ?? "");
    if (problem !== null) return problem;
  }
  if (provider === "basic") {
    const problem = userNameProblem(clientId);
    if (problem !== null) return problem;
  }
  return clientSecretEnc ? null : MISSING_SECRET[provider];
}
