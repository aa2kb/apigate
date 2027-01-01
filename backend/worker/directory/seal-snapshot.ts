import { getCipher } from "../lib/cipher";
import type { Bindings } from "../types";
import type { Snapshot } from "./snapshot";

/** Encrypts a snapshot together with its lookup key, so it cannot be moved to another address. */
export async function sealSnapshot(
  env: Bindings,
  key: string,
  snapshot: Snapshot,
): Promise<string> {
  const cipher = await getCipher(env);
  return cipher.encrypt(JSON.stringify({ format: 1, key, snapshot }));
}
