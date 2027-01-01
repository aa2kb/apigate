const VISIBLE_LENGTH = 8;

/** First characters of a secret, for lists. */
export function maskSecret(secret: string | undefined): string | null {
  return secret ? `${secret.slice(0, VISIBLE_LENGTH)}…` : null;
}
