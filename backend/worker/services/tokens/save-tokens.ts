import { connectionTokens } from "../../../db/schema";
import { now } from "../../lib/time";
import type { TokenSet } from "../../providers/types";
import type { EncryptedStore } from "../encrypted-store";
import type { DecryptedTokens } from "./decrypt-tokens";

/** What the provider returned, with the tokens it replaces: a refresh token that is left out stays valid. */
type NewTokens = TokenSet & { previous?: Pick<DecryptedTokens, "refreshToken"> };

/**
 * Saves a new token set (encrypted). Keeps the old refresh token if the provider
 * didn't return a new one. Resets the failure counter.
 */
export async function saveTokens(
  { db, cipher }: EncryptedStore,
  connectionId: string,
  tokens: NewTokens,
): Promise<DecryptedTokens> {
  const refreshedAt = now();
  const refreshToken = tokens.refreshToken ?? tokens.previous?.refreshToken ?? null;
  const values = {
    accessTokenEnc: await cipher.encrypt(tokens.accessToken),
    refreshTokenEnc: refreshToken ? await cipher.encrypt(refreshToken) : null,
    tokenType: tokens.tokenType,
    accessExpiresAt: refreshedAt + tokens.expiresIn * 1000,
    refreshedAt,
    refreshFailures: 0,
    lastError: null,
    keyVersion: cipher.version,
  };
  await db
    .insert(connectionTokens)
    .values({ connectionId, ...values })
    .onConflictDoUpdate({ target: connectionTokens.connectionId, set: values });
  return {
    accessToken: tokens.accessToken,
    refreshToken,
    tokenType: tokens.tokenType,
    expiresAt: values.accessExpiresAt,
  };
}
