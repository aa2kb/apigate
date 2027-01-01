import { expect, it } from "vitest";

import { discoverySql } from "./discovery-sql";

it.each(["latest", "hourly"] as const)(
  "uses a Double fallback for Analytics Engine durations (%s)",
  (times) => {
    const sql = discoverySql({ teamId: "tm_1234567890123456" }, times);
    expect(sql).toContain("IF(double1 >= 0, _sample_interval * double1, 0.0)");
    expect(sql).toContain("double2 >= 200 AND double2 < 300");
  },
);

it("splits calls by hour only when asked", () => {
  const scope = { teamId: "tm_1234567890123456" };
  expect(discoverySql(scope, "hourly")).toContain("GROUP BY endpoint, gateway, method, path, t\n");
  expect(discoverySql(scope, "latest")).toContain("GROUP BY endpoint, gateway, method, path\n");
});
