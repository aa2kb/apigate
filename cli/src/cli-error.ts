/** Exit codes: 0 done, 1 error, 2 not signed in (401), 3 not allowed (403). */
export const EXIT_CODES = { done: 0, failed: 1, notAllowed: 3, notSignedIn: 2 } as const;

type ErrorDetails = { cause?: unknown; code?: number };

/** A failure with the message to show and the exit code to return. */
export class CliError extends Error {
  override readonly name = "CliError";
  readonly code: number;

  constructor(message: string, { cause, code = EXIT_CODES.failed }: ErrorDetails = {}) {
    super(message, { cause });
    this.code = code;
  }
}
