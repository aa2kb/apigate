import { createCipher } from "./crypto";
import type { Cipher } from "./crypto";

let cached: { secret: string; cipher: Promise<Cipher> } | undefined;

/** The token cipher for this isolate (imported once per key). */
export function getCipher(env: { TOKEN_ENCRYPTION_KEY: string }): Promise<Cipher> {
  if (cached?.secret !== env.TOKEN_ENCRYPTION_KEY) {
    cached = { secret: env.TOKEN_ENCRYPTION_KEY, cipher: createCipher(env.TOKEN_ENCRYPTION_KEY) };
  }
  return cached.cipher;
}
