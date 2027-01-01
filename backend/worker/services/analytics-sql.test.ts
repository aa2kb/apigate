import { describe, expect, it } from "vitest";

import { apiStatsSql, logsSql, seriesSql, whereSql } from "./analytics-sql";

const TEAM = "tm_0123456789abcdef";
const ID = "in_0123456789abcdef";

describe("analytics SQL", () => {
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
    expect(() => whereSql({ teamId: "tm_x' OR 1=1 --" }, "24h")).toThrow();
    expect(() => whereSql({ teamId: TEAM, integrationId: "in_'" }, "24h")).toThrow();
    expect(() => whereSql({ teamId: TEAM }, "24h", { q: "x' OR '1'='1" })).toThrow();
    expect(() => whereSql({ teamId: TEAM }, "24h", { q: "%" })).toThrow();
  });

  it("groups series by time and optionally by integration or API", () => {
    expect(seriesSql({ teamId: TEAM }, "24h")).toContain("GROUP BY t ORDER BY t");
    expect(seriesSql({ teamId: TEAM }, "7d", "integration")).toContain(
      "GROUP BY t, integration_id",
    );
    expect(seriesSql({ teamId: TEAM }, "30d", "api")).toMatch(
      /INTERVAL '1' DAY.*GROUP BY t, method, path/,
    );
  });

  it("ranks APIs by method + path and lists logs newest first", () => {
    expect(apiStatsSql({ teamId: TEAM }, "24h")).toMatch(
      /quantileExactWeighted\(0\.95\).*GROUP BY method, path ORDER BY requests DESC LIMIT 200/,
    );
    expect(logsSql({ teamId: TEAM }, "1h", {}, 50)).toMatch(
      /ORDER BY timestamp DESC LIMIT 50 FORMAT JSON$/,
    );
    expect(logsSql({ teamId: TEAM }, "1h", {})).toContain("_sample_interval AS calls");
  });
});
