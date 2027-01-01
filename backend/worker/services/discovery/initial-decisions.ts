import type { Decisions } from "../../../db/schema";

/** What applies to a team that never changed a setting. */
export function initialDecisions(): Decisions {
  return {
    enabled: true,
    endpoints: {},
    review: { at: null, status: "Pending", assigned: 0, reviewed: 0 },
  };
}
