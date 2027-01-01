import type { OAuthTokenRow } from "../../../db/schema";
import type { Cipher } from "../../lib/crypto";

export type DecryptedTokens = {
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  expiresAt: number;
};

/** Opens the saved tokens of a connection. */
export async function decryptTokens(row: OAuthTokenRow, cipher: Cipher): Promise<DecryptedTokens> {
  return {
    accessToken: await cipher.decrypt(row.accessTokenEnc),
    refreshToken: row.refreshTokenEnc ? await cipher.decrypt(row.refreshTokenEnc) : null,
    tokenType: row.tokenType,
    expiresAt: row.accessExpiresAt,
  };
}
