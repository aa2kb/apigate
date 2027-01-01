import { eq, isNull, ne } from "drizzle-orm";

import { createDb, transaction } from "../../db/client";
import {
  connections,
  connectionTokens,
  gatewayAccess,
  gatewayEndpoints,
  gatewayKeys,
  gateways,
  identityRules,
  integrations,
  teamDomains,
} from "../../db/schema";
import type { Bindings } from "../types";
import type { Credential, Grant, Identity, Target } from "./snapshot";

/** Everything the gateway directory is built from. */
export type DirectoryRows = {
  hosts: { id: string; teamId: string; slug: string }[];
  customHosts: { id: string | null; teamId: string; hostname: string }[];
  keys: (Grant & { gateway: string; team: string })[];
  endpoints: { gateway: string; target: Target }[];
  credentials: Credential[];
  tokens: { id: string; accessTokenEnc: string; accessExpiresAt: number }[];
  rules: (Identity & { id: string; teamId: string })[];
};

// Select only fields the gateway uses. Never read recoverable gateway keys or refresh tokens.
const hostColumns = { id: gateways.id, teamId: gateways.teamId, slug: gateways.slug };
const customHostColumns = {
  id: teamDomains.gatewayId,
  teamId: teamDomains.teamId,
  hostname: teamDomains.hostname,
};
const keyColumns = {
  gateway: gatewayAccess.gatewayId,
  team: gatewayKeys.teamId,
  id: gatewayKeys.id,
  keyHash: gatewayKeys.keyHash,
  integrationId: gatewayKeys.integrationId,
  expiresAt: gatewayKeys.expiresAt,
};
const endpointColumns = {
  gateway: gatewayEndpoints.gatewayId,
  target: {
    id: integrations.id,
    teamId: integrations.teamId,
    connectionId: integrations.connectionId,
    upstreamUrl: integrations.upstreamUrl,
    routeMethod: integrations.routeMethod,
    routePath: integrations.routePath,
    timeoutSeconds: integrations.timeoutSeconds,
    rateLimitPerMinute: integrations.rateLimitPerMinute,
    allowedOrigins: integrations.allowedOrigins,
    logRequests: integrations.logRequests,
    transform: integrations.transform,
  },
};
const credentialColumns = {
  id: connections.id,
  teamId: connections.teamId,
  provider: connections.provider,
  status: connections.status,
  clientId: connections.clientId,
  clientSecretEnc: connections.clientSecretEnc,
  providerConfig: connections.providerConfig,
};
const tokenColumns = {
  id: connectionTokens.connectionId,
  accessTokenEnc: connectionTokens.accessTokenEnc,
  accessExpiresAt: connectionTokens.accessExpiresAt,
};
const ruleColumns = {
  id: identityRules.endpointId,
  teamId: identityRules.teamId,
  config: identityRules.config,
  revision: identityRules.revision,
};

/** A repeatable-read transaction gives every host the same consistent view. */
export async function readDirectoryRows(env: Bindings): Promise<DirectoryRows> {
  const [hosts, customHosts, keys, endpoints, credentials, tokens, rules] = await transaction(
    createDb(env),
    (tx) => [
      tx.select(hostColumns).from(gateways),
      tx.select(customHostColumns).from(teamDomains).where(ne(teamDomains.status, "failed")),
      tx
        .select(keyColumns)
        .from(gatewayAccess)
        .innerJoin(gatewayKeys, eq(gatewayAccess.keyId, gatewayKeys.id))
        .where(isNull(gatewayKeys.revokedAt))
        .orderBy(gatewayKeys.id),
      tx
        .select(endpointColumns)
        .from(gatewayEndpoints)
        .innerJoin(integrations, eq(gatewayEndpoints.endpointId, integrations.id))
        .orderBy(integrations.id),
      tx.select(credentialColumns).from(connections),
      tx.select(tokenColumns).from(connectionTokens),
      tx.select(ruleColumns).from(identityRules),
    ],
    "snapshot",
  );
  return { hosts, customHosts, keys, endpoints, credentials, tokens, rules };
}
