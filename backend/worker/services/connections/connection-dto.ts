import type { Connection, OAuthTokenRow } from "../../../db/schema";
import { encryptedLength } from "../../lib/crypto";
import { callbackUrl } from "../../lib/urls";
import { isStaticProvider } from "../../providers/static";
import { blankToNull } from "../blank-to-null";
import { allowedHostOf } from "./allowed-host";
import type { ConnectionEndpoint, ConnectionRecord } from "./connection-record";

const SHORT_VALUE = 8;
const SHORT_TAIL = -2;
const TAIL = -4;

/** Public shape of a connection (never includes secrets or tokens). */
export type ConnectionDto = {
  id: string;
  teamId: string;
  provider: string;
  name: string;
  status: Connection["status"];
  clientIdHint: string | null;
  /** Lengths of the saved client ID and secret, so the UI can show the same number of dots. */
  clientIdLength: number | null;
  clientSecretLength: number | null;
  hasClientSecret: boolean;
  providerConfig: Record<string, string> | null;
  /** Host of the allowed upstream URL: endpoints that use the connection must send to it. */
  allowedHost: string | null;
  scope: string | null;
  account: { userId: string | null; name: string | null; email: string | null } | null;
  callbackUrl: string;
  token: {
    expiresAt: number;
    refreshedAt: number;
    refreshFailures: number;
    lastError: string | null;
  } | null;
  /** The endpoints that use this connection. */
  endpoints: ConnectionEndpoint[];
  createdAt: number;
  updatedAt: number;
  connectedAt: number | null;
  lastUsedAt: number | null;
};

/** "abcd…wxyz" so people can tell keys apart without exposing them. */
function hint(value: string | null): string | null {
  if (!value) return null;
  if (value.length <= SHORT_VALUE) return `…${value.slice(SHORT_TAIL)}`;
  return `${value.slice(0, 4)}…${value.slice(TAIL)}`;
}

function describeCredentials(
  connection: Connection,
): Pick<
  ConnectionDto,
  "clientIdHint" | "clientIdLength" | "clientSecretLength" | "hasClientSecret"
> {
  return {
    clientIdHint: hint(connection.clientId),
    clientIdLength: connection.clientId ? connection.clientId.length : null,
    // Static credentials show no length: the secret is never echoed, not even as dots.
    clientSecretLength: isStaticProvider(connection.provider)
      ? null
      : encryptedLength(connection.clientSecretEnc),
    hasClientSecret: Boolean(connection.clientSecretEnc),
  };
}

function describeAccount(connection: Connection): ConnectionDto["account"] {
  if (!connection.accountUserId && !connection.accountName) return null;
  return {
    userId: connection.accountUserId,
    name: connection.accountName,
    email: connection.accountEmail,
  };
}

function describeToken(token: OAuthTokenRow): ConnectionDto["token"] {
  return {
    expiresAt: token.accessExpiresAt,
    refreshedAt: token.refreshedAt,
    refreshFailures: token.refreshFailures,
    lastError: token.lastError,
  };
}

/** What the API shows of a connection. */
export function toConnectionDto(
  { connection, token, endpoints }: ConnectionRecord,
  publicUrl: string,
): ConnectionDto {
  return {
    id: connection.id,
    teamId: connection.teamId,
    provider: connection.provider,
    name: connection.name,
    status: connection.status,
    ...describeCredentials(connection),
    providerConfig: connection.providerConfig,
    allowedHost: allowedHostOf(connection.providerConfig),
    scope: blankToNull(connection.providerConfig?.scope?.trim()),
    account: describeAccount(connection),
    callbackUrl: callbackUrl(publicUrl, connection.teamId, connection.id),
    token: token ? describeToken(token) : null,
    endpoints,
    createdAt: connection.createdAt,
    updatedAt: connection.updatedAt,
    connectedAt: connection.connectedAt,
    lastUsedAt: connection.lastUsedAt,
  };
}
