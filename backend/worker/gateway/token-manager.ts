import { eq } from "drizzle-orm";

import { connections } from "../../db/schema";
import type { Connection } from "../../db/schema";
import { now } from "../lib/time";
import { getProvider } from "../providers/registry";
import { decryptTokens } from "../services/tokens/decrypt-tokens";
import type { DecryptedTokens } from "../services/tokens/decrypt-tokens";
import { getTokenRow } from "../services/tokens/get-token-row";
import { tryRefresh } from "./refresh-token";
import type { TokenDeps, TokenRequest, TokenResult } from "./token-request";

type Refusal = Exclude<TokenResult, { ok: true }>;

const fail = (code: Refusal["code"], message: string): Refusal => ({ ok: false, code, message });

const unchanged = ({ accessToken, expiresAt }: DecryptedTokens): TokenResult => ({
  ok: true,
  accessToken,
  expiresAt,
  refreshed: false,
});

/** The saved token when it can be used as it is, a refusal, or null when it must be refreshed. */
function answerWithoutRefresh(
  deps: TokenDeps,
  { force, minValidityMs }: TokenRequest,
  current: DecryptedTokens,
): TokenResult | null {
  // Do not spend a single-use refresh token while its replacement cannot be saved.
  if (deps.readOnly && (force || current.expiresAt <= now())) {
    return fail("refresh_failed", "Token refresh is temporarily paused");
  }
  const needed = deps.readOnly ? 0 : minValidityMs;
  return !force && current.expiresAt - now() > needed ? unchanged(current) : null;
}

async function refreshConnection(
  deps: TokenDeps,
  { trigger, force }: TokenRequest,
  { connection, current }: { connection: Connection; current: DecryptedTokens },
): Promise<TokenResult> {
  const provider = getProvider(connection.provider);
  if (!provider || !current.refreshToken) {
    const message = "The token expired and can't be refreshed. Reconnect the connection.";
    return current.expiresAt > now() ? unchanged(current) : fail("needs_reconnect", message);
  }
  const refreshable = { connection, provider, refreshToken: current.refreshToken, trigger };
  const outcome = await tryRefresh(deps, refreshable);
  if ("ok" in outcome) return outcome;
  if (current.expiresAt - now() > 0 && !force) return unchanged(current);
  return fail(outcome.needsReconnect ? "needs_reconnect" : "refresh_failed", outcome.message);
}

/**
 * Returns an access token valid for at least `minValidityMs`, refreshing it first if needed
 * (or always, with `force`). Must only run inside the connection's Durable Object, because
 * Many providers issue single-use refresh tokens: two refreshes at the same time would break the connection.
 */
export async function ensureFreshToken(
  deps: TokenDeps,
  request: TokenRequest,
): Promise<TokenResult> {
  const { connectionId } = request;
  const connection = await deps.db.query.connections.findFirst({
    where: eq(connections.id, connectionId),
  });
  if (!connection) return fail("not_found", "Connection not found");
  const row = await getTokenRow(deps.db, connectionId);
  if (!row) return fail("not_connected", "This connection isn't signed in yet");
  if (connection.status === "needs_reconnect" && !request.force) {
    return fail("needs_reconnect", "The connection expired. Reconnect the connection.");
  }
  const current = await decryptTokens(row, deps.cipher);
  return (
    answerWithoutRefresh(deps, request, current) ??
    (await refreshConnection(deps, request, { connection, current }))
  );
}
