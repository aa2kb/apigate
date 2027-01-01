/** OpenAPI security schemes. Routes reference them by name (worker/routes.ts and worker/api/). */
export const SESSION_SCHEME = "session";
export const API_TOKEN_SCHEME = "apiToken";
export const GATEWAY_KEY_SCHEME = "gatewayKey";

/** Either a console session token or a personal API token (an alternative, not both). */
export const sessionAuth: Record<string, string[]>[] = [
  { [SESSION_SCHEME]: [] },
  { [API_TOKEN_SCHEME]: [] },
];
export const gatewayKeyAuth = [{ [GATEWAY_KEY_SCHEME]: [] }];

type Bearer = { type: "http"; scheme: "bearer"; description: string; bearerFormat?: string };
/** Describe the bearer credentials accepted by the documented routes. */
export function securitySchemes(): Record<string, Bearer> {
  return {
    [SESSION_SCHEME]: {
      type: "http" as const,
      scheme: "bearer",
      bearerFormat: "JWT",
      description:
        "Clerk session token of the signed-in user (email-code sign-in at /sign-in; sessions last 90 days).",
    },
    [API_TOKEN_SCHEME]: {
      type: "http" as const,
      scheme: "bearer",
      description:
        "Personal API token `apt_…` of the same person (create one under Me, or in the console's Profile). Used by the CLI as APIGATE_TOKEN. A confirmed Clerk deletion or ban invalidates personal tokens on use.",
    },
    [GATEWAY_KEY_SCHEME]: {
      type: "http" as const,
      scheme: "bearer",
      description: "Gateway key `sgw_…` (see Gateway keys).",
    },
  };
}
