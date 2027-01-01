import { expect, it } from "vitest";

import { toTeamAnalytics } from "./to-team-analytics";

const PERIOD = { range: "24h", now: Date.parse("2026-12-05T10:30:00Z") } as const;

it("sums integrations into the team series and keeps one series each, busiest first", () => {
  const nine = "2026-12-05 09:00:00";
  const rows = [
    { t: nine, integration_id: "in_a", requests: "2", errors: "0", duration_sum: 200 },
    { t: nine, integration_id: "in_b", requests: "5", errors: "1", duration_sum: 500 },
    {
      t: "2026-12-05 10:00:00",
      integration_id: "in_a",
      requests: "1",
      errors: "0",
      duration_sum: 100,
    },
  ];
  const { totals, integrations } = toTeamAnalytics(PERIOD, { available: true, rows });
  expect(totals.requests).toBe(8);
  expect(integrations.map(({ integrationId, total }) => [integrationId, total])).toEqual([
    ["in_b", 5],
    ["in_a", 3],
  ]);
  expect(integrations[1]?.requests.slice(-2)).toEqual([2, 1]);
});
