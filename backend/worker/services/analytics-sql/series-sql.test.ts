import { expect, it } from "vitest";

import { seriesSql } from "./series-sql";

const SCOPE = { teamId: "tm_0123456789abcdef" };

it("groups series by time and optionally by integration or API", () => {
  expect(seriesSql(SCOPE, "24h")).toMatch(/GROUP BY t ORDER BY t FORMAT JSON$/);
  expect(seriesSql(SCOPE, "7d", { by: "integration" })).toContain("GROUP BY t, integration_id");
  expect(seriesSql(SCOPE, "30d", { by: "api", limit: 50 })).toMatch(
    /INTERVAL '1' DAY.*GROUP BY t, method, path ORDER BY t LIMIT 50 FORMAT JSON$/,
  );
});
