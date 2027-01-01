import type { Integration } from "../../db/schema";

/** Browser origins an endpoint allows (its settings). */
export const integrationOrigins = (endpoint: Pick<Integration, "allowedOrigins">): string[] =>
  endpoint.allowedOrigins ?? [];
