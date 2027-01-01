import { describe, expect, it } from "vitest";

import { whereSql } from "./analytics-sql";

const TEAM = "tm_0123456789abcdef";
const ID = "in_0123456789abcdef";

describe("analytics conditions", () => {
  it("scopes every query to the team, and to the integration index when given", () => {
    expect(whereSql({ teamId: TEAM }, "24h")).toBe(
      `WHERE blob1 = '${TEAM}' AND timestamp > NOW() - INTERVAL '86400' SECOND`,
    );
    expect(whereSql({ teamId: TEAM, integrationId: ID }, "1h")).toMatch(
      new RegExp(`^WHERE index1 = '${ID}' AND blob1 = '${TEAM}'`),
    );
  });

  it("adds status, method and path filters", () => {
    const sql = whereSql({ teamId: TEAM }, "1h", {
      status: "4xx",
      method: "POST",
      q: "/api/v2/case",
    });
    expect(sql).toContain("double2 >= 400 AND double2 < 500");
    expect(sql).toContain("blob3 = 'POST'");
    expect(sql).toContain("blob6 LIKE '%/api/v2/case%'");
  });

  it("refuses anything unsafe to inline", () => {
    expect(() => whereSql({ teamId: "tm_x' OR 1=1 --" }, "24h")).toThrow("Invalid team id");
    const scope = { teamId: TEAM, integrationId: "in_'" };
    expect(() => whereSql(scope, "24h")).toThrow("Invalid integration id");
    expect(() => whereSql({ teamId: TEAM }, "24h", { q: "x' OR '1'='1" })).toThrow("search");
    expect(() => whereSql({ teamId: TEAM }, "24h", { q: "%" })).toThrow("search");
  });
});
