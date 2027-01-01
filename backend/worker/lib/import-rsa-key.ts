import { importSPKI } from "jose";
import type { CryptoKey } from "jose";

const PEM = /^-----BEGIN PUBLIC KEY-----\s+[a-zA-Z0-9+/=\s]+-----END PUBLIC KEY-----$/;
const MINIMUM_BITS = 2048;

/** Reads an RSA public key of at least 2048 bits from SPKI PEM text, and throws on anything else. */
export async function importRsaKey(pem: string): Promise<CryptoKey> {
  const text = pem.trim();
  if (!PEM.test(text)) throw new Error("The public key is not SPKI PEM");
  const key = await importSPKI(text, "RS256");
  const { algorithm } = key;
  const isLongEnough =
    "modulusLength" in algorithm && Number(algorithm.modulusLength) >= MINIMUM_BITS;
  if (!isLongEnough) throw new Error("The public key is not RSA with at least 2048 bits");
  return key;
}
