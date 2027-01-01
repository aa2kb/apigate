import { eq, isNull, ne } from "drizzle-orm";
import type { Context, Next } from "hono";

import { transaction, createDb } from "../../db/client";
import {
  gateways,
  teamDomains,
  gatewayAccess,
  gatewayKeys,
  gatewayEndpoints,
  integrations,
  connections,
  connectionTokens,
  identityRules,
} from "../../db/schema";
import { tokenStub } from "../gateway/token-stub";
import { getCipher } from "../lib/cipher";
import { sha256Hex } from "../lib/hash";
import { defaultGatewayId } from "../lib/ids";
import { readOnly } from "../read-only";
import type { AppEnv, Bindings } from "../types";
import { directoryKey, directoryName, unpack } from "./snapshot";
import type { DirectoryEnv, Snapshot } from "./snapshot";

// A repeatable-read transaction gives every host the same consistent view. Select only fields
// the gateway uses. Never read recoverable gateway keys or refresh tokens.
export async function projections(env: Bindings) {
  const db = createDb(env);
  const [hosts, custom, keys, endpoints, credentials, tokens, rules] = await transaction(
    db,
    (tx) => [
      tx.select({ id: gateways.id, teamId: gateways.teamId, slug: gateways.slug }).from(gateways),
      tx
        .select({
          id: teamDomains.gatewayId,
          teamId: teamDomains.teamId,
          hostname: teamDomains.hostname,
        })
        .from(teamDomains)
        .where(ne(teamDomains.status, "failed")),
      tx
        .select({
          gateway: gatewayAccess.gatewayId,
          team: gatewayKeys.teamId,
          id: gatewayKeys.id,
          keyHash: gatewayKeys.keyHash,
          integrationId: gatewayKeys.integrationId,
          expiresAt: gatewayKeys.expiresAt,
        })
        .from(gatewayAccess)
        .innerJoin(gatewayKeys, eq(gatewayAccess.keyId, gatewayKeys.id))
        .where(isNull(gatewayKeys.revokedAt))
        .orderBy(gatewayKeys.id),
      tx
        .select({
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
        })
        .from(gatewayEndpoints)
        .innerJoin(integrations, eq(gatewayEndpoints.endpointId, integrations.id))
        .orderBy(integrations.id),
      tx
        .select({
          id: connections.id,
          teamId: connections.teamId,
          provider: connections.provider,
          status: connections.status,
          clientId: connections.clientId,
          clientSecretEnc: connections.clientSecretEnc,
          providerConfig: connections.providerConfig,
        })
        .from(connections),
      tx
        .select({
          id: connectionTokens.connectionId,
          accessTokenEnc: connectionTokens.accessTokenEnc,
          accessExpiresAt: connectionTokens.accessExpiresAt,
        })
        .from(connectionTokens),
      tx
        .select({
          id: identityRules.endpointId,
          teamId: identityRules.teamId,
          config: identityRules.config,
          revision: identityRules.revision,
        })
        .from(identityRules),
    ],
    true,
  );
  const byId = new Map<string, Snapshot>();
  const records = new Map<string, Snapshot>();
  for (const { id, teamId, slug } of hosts) {
    const snapshot: Snapshot = { teamId, gatewayId: id, grants: [], endpoints: [] };
    byId.set(id, snapshot);
    records.set(await directoryKey(`${slug}.${env.GATEWAY_BASE_DOMAIN}`), snapshot);
    if (id === defaultGatewayId(teamId)) {
      records.set(await directoryKey(`legacy:${teamId}`), snapshot);
    }
  }
  for (const { id, teamId, hostname } of custom) {
    const snapshot = id && byId.get(id);
    if (snapshot && snapshot.teamId === teamId) records.set(await directoryKey(hostname), snapshot);
  }
  for (const { gateway, team, ...grant } of keys) {
    const snapshot = byId.get(gateway);
    if (snapshot?.teamId === team) snapshot.grants.push(grant);
  }
  const credentialsById = new Map(credentials.map((c) => [c.id, c]));
  const tokensById = new Map(tokens.map(({ id, ...token }) => [id, token]));
  const rulesById = new Map(rules.map((r) => [r.id, r]));
  for (const { gateway, target } of endpoints) {
    const snapshot = byId.get(gateway);
    if (snapshot?.teamId !== target.teamId) throw new Error("Mismatched endpoint assignment");
    const connection = target.connectionId ? credentialsById.get(target.connectionId) : null;
    if (target.connectionId && connection?.teamId !== snapshot.teamId) {
      throw new Error("Mismatched credential");
    }
    const access = connection ? tokensById.get(connection.id) : null;
    const rule = rulesById.get(target.id);
    const identity =
      rule?.teamId === snapshot.teamId ? { config: rule.config, revision: rule.revision } : null;
    snapshot.endpoints.push({
      target,
      connection: connection ?? null,
      access: access ?? null,
      identity,
    });
  }
  return {
    records,
    gateways: hosts.length,
    addresses: records.size,
    grants: keys.length,
    endpoints: endpoints.length,
  };
}

export async function seal(env: Bindings, key: string, snapshot: Snapshot) {
  return (await getCipher(env)).encrypt(JSON.stringify({ format: 1, key, snapshot }));
}

// Only the named publication object writes KV. Remember successful digests
// separately from KV so a cached read can never undo a rapid edit or revocation.
export async function publish(env: DirectoryEnv, storage: DurableObjectStorage, audit = false) {
  await storage.setAlarm(Date.now() + 10_000);
  const { records, ...counts } = await projections(env);
  const previous = await storage.list<string>({ prefix: "v1:" });
  let written = 0;
  for (const [key, snapshot] of records) {
    const digest = await sha256Hex(JSON.stringify(snapshot));
    if (previous.get(key) !== digest) {
      // Persist intent before I/O so a failed or interrupted write gets retried.
      await storage.put(key, "pending");
      await env.GATEWAY_KV.put(key, await seal(env, key, snapshot));
      await storage.put(key, digest);
      written++;
    }
    previous.delete(key);
  }
  for (const key of previous.keys()) {
    await env.GATEWAY_KV.delete(key);
    await storage.delete(key);
  }
  if (audit) {
    const pending = new Set(records.keys());
    let cursor: string | undefined;
    do {
      const page = await env.GATEWAY_KV.list({ prefix: "v1:", ...(cursor && { cursor }) });
      for (const { name } of page.keys) {
        const raw = await env.GATEWAY_KV.get(name, { cacheTtl: 30 });
        if (
          !pending.delete(name) ||
          !raw ||
          JSON.stringify(await unpack(env, name, raw)) !== JSON.stringify(records.get(name))
        ) {
          throw new Error("Gateway comparison failed");
        }
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    if (pending.size > 0) throw new Error("Missing gateway records");
  }
  await storage.deleteAlarm();
  return { ...counts, written, removed: previous.size, compared: audit ? records.size : 0 };
}

export function refreshDirectory(env: Bindings) {
  if (!env.GATEWAY_KV) return undefined;
  return tokenStub(env, directoryName).publishDirectory(false);
}

// Cover control-plane mutations including cascades, OAuth callbacks and onboarding.
// Proxy calls and ordinary reads never cause a refresh.
export async function publishChanges(c: Context<AppEnv>, next: Next) {
  if (readOnly(c.env)) return next();
  try {
    await next();
  } finally {
    const changed =
      c.req.path.endsWith("/api/callback") ||
      (c.var.user &&
        c.req.path.startsWith("/api/") &&
        ["POST", "PATCH", "PUT", "DELETE"].includes(c.req.method));
    if (changed && c.env.GATEWAY_KV) {
      c.executionCtx.waitUntil(Promise.resolve(refreshDirectory(c.env)));
    }
  }
}
