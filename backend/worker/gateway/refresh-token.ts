import { eq } from "drizzle-orm";

import { connections } from "../../db/schema";
import type { Connection } from "../../db/schema";
import { errorMessage } from "../lib/error-message";
import { now } from "../lib/time";
import { TokenEndpointError } from "../providers/token-endpoint-error";
import type { OAuthProvider } from "../providers/types";
import { recordAudit } from "../services/audit";
import { providerContext } from "../services/connections/provider-context";
import { recordRefreshFailure } from "../services/tokens/record-refresh-failure";
import { saveTokens } from "../services/tokens/save-tokens";
import type { RefreshTrigger, TokenDeps, TokenResult } from "./token-request";

/** A connection whose refresh token can be spent. */
export type Refreshable = {
  connection: Connection;
  provider: OAuthProvider;
  refreshToken: string;
  trigger: RefreshTrigger;
};

/** Why a refresh did not work, and whether someone must sign in again. */
export type RefreshFailure = { needsReconnect: boolean; message: string };

function refreshFailure(error: unknown): string {
  if (error instanceof TokenEndpointError) return error.message;
  return `Refresh failed: ${String(errorMessage(error) ?? error)}`;
}

const actorOf = (trigger: RefreshTrigger): string | null =>
  trigger.source === "user" ? trigger.userId : null;

const detailsOf = (trigger: RefreshTrigger): { gatewayKeyId?: string; reason?: string } =>
  trigger.source === "gateway"
    ? { gatewayKeyId: trigger.gatewayKeyId, reason: trigger.reason }
    : {};

async function spendRefreshToken(
  deps: TokenDeps,
  { connection, provider, refreshToken, trigger }: Refreshable,
): Promise<TokenResult> {
  const { db, cipher, publicUrl, fetcher } = deps;
  const ctx = await providerContext(connection, cipher, publicUrl);
  const tokens = await provider.refresh(ctx, refreshToken, fetcher);
  const saved = await saveTokens(deps, connection.id, { ...tokens, previous: { refreshToken } });
  if (connection.status === "needs_reconnect") {
    await db
      .update(connections)
      .set({ status: "connected", updatedAt: now() })
      .where(eq(connections.id, connection.id));
  }
  const { accessToken, expiresAt } = saved;
  await recordAudit(db, {
    teamId: connection.teamId,
    actorUserId: actorOf(trigger),
    source: trigger.source,
    action: "token.refreshed",
    targetId: connection.id,
    metadata: {
      ...detailsOf(trigger),
      connectionId: connection.id,
      name: connection.name,
      expiresAt,
    },
  });
  return { ok: true, accessToken, expiresAt, refreshed: true };
}

/** Gets a new access token and saves it. A failure is recorded and returned, not thrown. */
export async function tryRefresh(
  deps: TokenDeps,
  refreshable: Refreshable,
): Promise<TokenResult | RefreshFailure> {
  const { connection, trigger } = refreshable;
  try {
    return await spendRefreshToken(deps, refreshable);
  } catch (error) {
    const message = refreshFailure(error);
    const needsReconnect = await recordRefreshFailure(deps.db, connection.id, message);
    await recordAudit(deps.db, {
      teamId: connection.teamId,
      actorUserId: actorOf(trigger),
      source: trigger.source,
      action: needsReconnect ? "connection.needs_reconnect" : "token.refresh_failed",
      targetId: connection.id,
      metadata: {
        ...detailsOf(trigger),
        connectionId: connection.id,
        name: connection.name,
        message,
      },
    });
    return { needsReconnect, message };
  }
}
