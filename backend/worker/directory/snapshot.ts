import type { Connection, Integration } from "../../db/schema";
import type { StoredRule } from "../identity-model";
import { getCipher } from "../lib/cipher";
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
export const directoryKey = async (address: string) => `v1:${await sha256Hex(address)}`;

// Authenticate the entire projection including its lookup address. No plaintext
// host names, route rules, authorizations or provider data are stored in KV.
export async function unpack(env: Bindings, key: string, encrypted: string): Promise<Snapshot> {
  const data = JSON.parse(await (await getCipher(env)).decrypt(encrypted));
  if (
    data?.key !== key ||
    data.format !== 1 ||
    !data.snapshot?.teamId ||
    !data.snapshot.gatewayId ||
    !Array.isArray(data.snapshot.grants) ||
    !Array.isArray(data.snapshot.endpoints)
  ) {
    throw new Error("Invalid gateway projection");
  }
  return data.snapshot;
}
