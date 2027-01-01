/** Length of the plain text inside an encrypted value (AES-GCM adds a 16-byte tag), without decrypting it. */
export function encryptedLength(payload: string | null): number | null {
  const data = payload?.split(".")[2];
  if (!data) return null;
  return Math.max(0, Math.floor((data.length * 3) / 4) - 16);
}
