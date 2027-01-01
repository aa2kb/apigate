import { apiErrorMessage } from "./api-error-message.ts";
import { CliError, EXIT_CODES } from "./cli-error.ts";

const CODES: ReadonlyMap<number, number> = new Map([
  [401, EXIT_CODES.notSignedIn],
  [403, EXIT_CODES.notAllowed],
]);

/** Turns a refused request into the error to show, with its exit code. */
export async function replyError(response: Response): Promise<CliError> {
  const message = await apiErrorMessage(response);
  return new CliError(message, { code: CODES.get(response.status) ?? EXIT_CODES.failed });
}
