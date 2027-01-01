import { fromBase64Url } from "./from-base64url";
import { toBase64Url } from "./to-base64url";

/** Current encryption key version (stored next to encrypted values for rotation). */
export const KEY_VERSION = 1;

export type Cipher = {
  version: number;
  encrypt: (plain: string) => Promise<string>;
  decrypt: (payload: string) => Promise<string>;
};

/** Imports a 32-byte AES-GCM key given as base64 / base64url. */
async function importKey(secret: string): Promise<CryptoKey> {
  const raw = fromBase64Url(secret.trim());
  if (raw.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must be 32 bytes (base64)");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** AES-256-GCM cipher. Output: `v{version}.{iv}.{ciphertext}` (base64url). */
export async function createCipher(secret: string | undefined): Promise<Cipher> {
  if (!secret) throw new Error("TOKEN_ENCRYPTION_KEY is not set");
  const key = await importKey(secret);
  return {
    version: KEY_VERSION,
    async encrypt(plain) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        new TextEncoder().encode(plain),
      );
      return `v${KEY_VERSION}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(data))}`;
    },
    async decrypt(payload) {
      const [version, iv, data] = payload.split(".");
      if (version !== `v${KEY_VERSION}` || !iv || !data) {
        throw new Error("Unsupported encrypted value");
      }
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromBase64Url(iv) },
        key,
        fromBase64Url(data),
      );
      return new TextDecoder().decode(plain);
    },
  };
}

export { encryptedLength } from "./encrypted-length";
