/** The origins a session token may come from, or undefined when that is not checked. */
export function authorizedParties(env: {
  /** Comma-separated origins allowed in the token's azp claim (production: https://apigate.dev). Empty = not checked. */
  CLERK_AUTHORIZED_PARTIES?: string;
}): string[] | undefined {
  const list = (env.CLERK_AUTHORIZED_PARTIES ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}
