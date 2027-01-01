import type { ApiToken } from "../../../db/schema";

export type ApiTokenDto = Omit<ApiToken, "tokenHash">;

/** Strip the secret hash from a token before returning it. */
export function toTokenDto({ tokenHash: _hash, ...rest }: ApiToken): ApiTokenDto {
  return rest;
}
