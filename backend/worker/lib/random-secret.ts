import { toBase64Url } from "./to-base64url";

/** Opaque random secret, base64url-encoded (for OAuth state and gateway keys). */
export function randomSecret(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}
