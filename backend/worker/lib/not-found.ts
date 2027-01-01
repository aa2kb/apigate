import { HttpError } from "./http-error";

/** A 404 that says what was not found. */
export const notFound = (what: string): HttpError =>
  new HttpError(404, "not_found", `${what} not found`);
