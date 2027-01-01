import type { GatewayKey } from "../../../db/schema";

export type GatewayKeyDto = Omit<GatewayKey, "keyHash" | "keyEnc"> & { copyable: boolean };

/** Remove secrets and announce whether the key has a stored copy. */
export function toKeyDto({ keyHash: _hash, keyEnc, ...rest }: GatewayKey): GatewayKeyDto {
  return { ...rest, copyable: keyEnc !== null };
}
