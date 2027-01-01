import type { RouteConfig } from "@hono/zod-openapi";

import * as s from "../schemas";
import { json } from "./json-response";

type Responses = RouteConfig["responses"];

export const unavailable = json(
  s.ErrorSchema,
  "Temporarily unavailable. For read_only, retry after the Retry-After interval in seconds.",
);

/** Documents common errors, including the retry instructions for a paused database. */
export const errors = (...codes: (400 | 401 | 403 | 404 | 409 | 502 | 503)[]): Responses =>
  Object.fromEntries(
    codes.map((code) => [code, code === 503 ? unavailable : json(s.ErrorSchema, "Error")]),
  );

export const session = [401, 403, 503] as const;
