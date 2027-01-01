/** An error with an HTTP status that handlers can throw; turned into an ApiError response. */
export class HttpError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 502 | 503;
  readonly code: string;
  constructor(status: HttpError["status"], code: string, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}
