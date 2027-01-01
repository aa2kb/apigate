import { HttpError } from "./http-error";

/** A 400 for a request that cannot be used as sent. */
export const badRequest = (message: string): HttpError =>
  new HttpError(400, "invalid_request", message);
