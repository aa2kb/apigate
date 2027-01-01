import { and, eq } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { identityRules } from "../../../db/schema";

/** An endpoint of a team. */
export type TeamEndpoint = { teamId: string; endpointId: string };

/** Matches the identity rule of one endpoint. */
export function endpointRule({ teamId, endpointId }: TeamEndpoint): SQL | undefined {
  return and(eq(identityRules.teamId, teamId), eq(identityRules.endpointId, endpointId));
}
