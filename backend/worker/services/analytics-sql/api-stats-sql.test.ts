import { expect, it } from "vitest";

import { apiStatsSql } from "./api-stats-sql";

it("ranks APIs by method + path", () => {
  expect(apiStatsSql({ teamId: "tm_0123456789abcdef" }, "24h")).toMatch(
    /quantileExactWeighted\(0\.95\).*GROUP BY method, path ORDER BY requests DESC LIMIT 200/,
  );
});
