import { HttpError } from "./http-error";

/** A 403 for something the caller may not do. */
export const forbidden = (message = "You don't have permission to do this"): HttpError =>
  new HttpError(403, "forbidden", message);
