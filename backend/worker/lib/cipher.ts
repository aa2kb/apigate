import { createCipher } from "./crypto";
import type { Cipher } from "./crypto";

/** Makes the token cipher from the Worker's encryption key. Nothing is kept between calls. */
export async function getCipher(env: { TOKEN_ENCRYPTION_KEY: string }): Promise<Cipher> {
  return createCipher(env.TOKEN_ENCRYPTION_KEY);
}
