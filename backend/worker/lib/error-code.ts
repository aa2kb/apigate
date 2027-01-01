const SAFE_CODE = /^[\w.-]{1,64}$/;

function isSafeCode(value: unknown): value is string {
  return typeof value === "string" && SAFE_CODE.test(value);
}

/**
 * A short code that is safe to log for any thrown value: its `code` (Postgres, network, our own errors), its
 * `reason` (Clerk), the code of its cause (Drizzle wraps the Postgres error) or else its name. Never the message,
 * which can hold an email address, a link or query values.
 */
export function errorCode(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const { cause, name } = error;
  const candidates: readonly unknown[] = [
    "code" in error && error.code,
    "reason" in error && error.reason,
    cause instanceof Error && "code" in cause && cause.code,
    name,
  ];
  return candidates.find((value) => isSafeCode(value)) ?? "unknown";
}
