/** Standard JSON error body returned by the API. */
export type ApiError = { error: { code: string; message: string } };

/** Builds the JSON body of an error answer. */
export function apiError(code: string, message: string): ApiError {
  return { error: { code, message } };
}

export { badRequest } from "./bad-request";
export { HttpError } from "./http-error";
export { notFound } from "./not-found";
export { conflict } from "./conflict";
