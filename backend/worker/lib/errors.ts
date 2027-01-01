/** Standard JSON error body returned by the API. */
export type ApiError = { error: { code: string; message: string } };

export function apiError(code: string, message: string): ApiError {
  return { error: { code, message } };
}

/** An error with an HTTP status that handlers can throw; turned into an ApiError response. */
export class HttpError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 502 | 503;
  readonly code: string;
  constructor(status: HttpError["status"], code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFound = (what: string) => new HttpError(404, "not_found", `${what} not found`);
export const forbidden = (message = "You don't have permission to do this") =>
  new HttpError(403, "forbidden", message);
export const conflict = (message: string) => new HttpError(409, "conflict", message);
export const badRequest = (message: string) => new HttpError(400, "invalid_request", message);
