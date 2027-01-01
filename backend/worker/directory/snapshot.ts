import type { Connection, Integration } from "../../db/schema";
import type { StoredRule } from "../identity-model";
import { sha256Hex } from "../lib/hash";
import type { Bindings } from "../types";

export type Target = Pick<
  Integration,
  | "id"
  | "teamId"
  | "connectionId"
  | "upstreamUrl"
  | "routeMethod"
  | "routePath"
  | "timeoutSeconds"
  | "rateLimitPerMinute"
  | "allowedOrigins"
  | "logRequests"
  | "transform"
>;
export type Credential = Pick<
  Connection,
  "id" | "teamId" | "provider" | "status" | "clientId" | "clientSecretEnc" | "providerConfig"
>;
export type Identity = { config: StoredRule; revision: number };
export type Grant = {
  id: string;
  keyHash: string;
  integrationId: string | null;
  expiresAt: number | null;
};
export type Endpoint = {
  target: Target;
  connection: Credential | null;
  access: { accessTokenEnc: string; accessExpiresAt: number } | null;
  identity: Identity | null;
};
export type Snapshot = {
  teamId: string;
  gatewayId: string;
  grants: Grant[];
  endpoints: Endpoint[];
};
export type DirectoryEnv = Bindings & { GATEWAY_KV: KVNamespace };
export const directoryName = "directory:v1";

/** The KV key of a gateway address. The address itself is never stored. */
export async function directoryKey(address: string): Promise<string> {
  return `v1:${await sha256Hex(address)}`;
}
