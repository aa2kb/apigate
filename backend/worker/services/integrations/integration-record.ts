import type { Connection, Integration } from "../../../db/schema";

/** An endpoint with the connection it uses. */
export type IntegrationRecord = { integration: Integration; connection: Connection | null };
