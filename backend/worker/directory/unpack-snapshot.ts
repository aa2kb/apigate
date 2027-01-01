import { getCipher } from "../lib/cipher";
import { isRecord } from "../lib/is-record";
import type { Bindings } from "../types";
import type { Snapshot } from "./snapshot";

// Only this Worker can write an authenticated projection, so its outline is enough to recognize one.
function isSnapshot(value: unknown): value is Snapshot {
  return (
    isRecord(value) &&
    Boolean(value.teamId) &&
    Boolean(value.gatewayId) &&
    Array.isArray(value.grants) &&
    Array.isArray(value.endpoints)
  );
}

/**
 * Authenticates the entire projection including its lookup address. No plaintext host names, route
 * rules, authorizations or provider data are stored in KV.
 */
export async function unpackSnapshot(
  env: Bindings,
  key: string,
  encrypted: string,
): Promise<Snapshot> {
  const cipher = await getCipher(env);
  const data: unknown = JSON.parse(await cipher.decrypt(encrypted));
  if (!isRecord(data) || data.key !== key || data.format !== 1 || !isSnapshot(data.snapshot)) {
    throw new Error("Invalid gateway projection");
  }
  return data.snapshot;
}
