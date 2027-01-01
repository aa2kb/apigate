import { HttpError } from "./http-error";

/** A 409 for a request that clashes with what is stored. */
export const conflict = (message: string): HttpError => new HttpError(409, "conflict", message);
