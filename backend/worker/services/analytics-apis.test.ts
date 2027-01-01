import { describe, expect, it } from "vitest";

import { toApiStats } from "./analytics-apis";

const NOW = Date.parse("2026-12-05T10:30:00Z");

describe("API stats", () => {
  it("joins totals with each API's series", () => {
    const stats = [
      {
        method: "GET",
        path: "/api/v2/me",
        requests: "10",
        errors: "2",
        duration_sum: 1000,
        p95: 240.4,
        last_seen: "2026-12-05 10:20:00",
        t: "",
      },
      {
        method: "POST",
        path: "",
        requests: "1",
        errors: "0",
        duration_sum: 50,
        p95: 50,
        last_seen: "2026-12-05 09:10:00",
        t: "",
      },
    ];
    const series = [
      {
        t: "2026-12-05 09:00:00",
        method: "GET",
        path: "/api/v2/me",
        requests: "4",
        errors: "0",
        duration_sum: 400,
      },
      {
        t: "2026-12-05 10:00:00",
        method: "GET",
        path: "/api/v2/me",
        requests: "6",
        errors: "2",
        duration_sum: 600,
      },
    ];
    const a = toApiStats("24h", stats, series, NOW);
    expect(a.starts).toHaveLength(24);
    expect(a.apis[0]).toMatchObject({
      method: "GET",
      path: "/api/v2/me",
      requests: 10,
      errors: 2,
      errorRate: 20,
      avgMs: 100,
      p95Ms: 240,
      lastSeenAt: Date.parse("2026-12-05T10:20:00Z"),
    });
    expect(a.apis[0]!.series.slice(-2)).toEqual([4, 6]);
    expect(a.apis[1]).toMatchObject({ path: "/", requests: 1, errorRate: 0 });
    expect(a.apis[1]!.series.every((n) => n === 0)).toBe(true);
  });

  it("folds IDs into one route and merges their totals, series and last seen", () => {
    const stats = [
      {
        method: "GET",
        path: "/task/8841/dessert",
        requests: "6",
        errors: "1",
        duration_sum: 600,
        p95: 200,
        last_seen: "2026-12-05 10:10:00",
        t: "",
      },
      {
        method: "GET",
        path: "/task/9000/dessert",
        requests: "4",
        errors: "0",
        duration_sum: 200,
        p95: 80,
        last_seen: "2026-12-05 10:25:00",
        t: "",
      },
      {
        method: "GET",
        path: "/health",
        requests: "2",
        errors: "0",
        duration_sum: 20,
        p95: 10,
        last_seen: "2026-12-05 10:00:00",
        t: "",
      },
    ];
    const series = [
      {
        t: "2026-12-05 09:00:00",
        method: "GET",
        path: "/task/8841/dessert",
        requests: "6",
        errors: "1",
        duration_sum: 600,
      },
      {
        t: "2026-12-05 10:00:00",
        method: "GET",
        path: "/task/9000/dessert",
        requests: "4",
        errors: "0",
        duration_sum: 200,
      },
      {
        t: "2026-12-05 10:00:00",
        method: "GET",
        path: "/health",
        requests: "2",
        errors: "0",
        duration_sum: 20,
      },
    ];
    const a = toApiStats("24h", stats, series, NOW);
    expect(a.apis.map((x) => x.path)).toEqual(["/task/{id}/dessert", "/health"]);
    expect(a.apis[0]).toMatchObject({
      source: "Auto",
      groupId: null,
      requests: 10,
      errors: 1,
      errorRate: 10,
      avgMs: 80,
      p95Ms: 200,
      lastSeenAt: Date.parse("2026-12-05T10:25:00Z"),
    });
    expect(a.apis[0]!.series.slice(-2)).toEqual([6, 4]);
    expect(a.apis[1]).toMatchObject({ source: "Direct", p95Ms: 10 });
  });

  it("uses a saved group, and only from its start time when it was saved without regrouping", () => {
    const stats = [
      {
        method: "GET",
        path: "/task/search/dessert",
        requests: "5",
        errors: "0",
        duration_sum: 50,
        p95: 10,
        last_seen: "2026-12-05 10:20:00",
        t: "",
      },
    ];
    const series = [
      {
        t: "2026-12-05 08:00:00",
        method: "GET",
        path: "/task/search/dessert",
        requests: "2",
        errors: "0",
        duration_sum: 20,
      },
      {
        t: "2026-12-05 10:00:00",
        method: "GET",
        path: "/task/search/dessert",
        requests: "3",
        errors: "0",
        duration_sum: 30,
      },
    ];
    const rule = {
      id: "pg_1",
      name: "Task desserts",
      method: "GET" as const,
      kind: "pattern" as const,
      pattern: "/task/{id}/dessert",
      appliesFrom: Date.parse("2026-12-05T10:15:00Z"),
    };
    const a = toApiStats("24h", stats, series, NOW, true, [rule]);
    expect(a.apis.map((x) => [x.path, x.source, x.groupName, x.requests])).toEqual([
      ["/task/{id}/dessert", "Direct", "Task desserts", 3],
      ["/task/search/dessert", "Direct", null, 2],
    ]);
    const all = toApiStats("24h", stats, series, NOW, true, [{ ...rule, appliesFrom: 0 }]);
    expect(all.apis).toHaveLength(1);
    expect(all.apis[0]).toMatchObject({ requests: 5, groupId: "pg_1" });
  });
});
