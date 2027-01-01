import { expect, it } from "vitest";

import { toApiStats } from "./to-api-stats";

const PERIOD = { range: "24h", now: Date.parse("2026-12-05T10:30:00Z") } as const;

type Counts = { requests: string; errors: string; duration_sum: number };
const counts = (requests: number, errors: number, duration_sum: number): Counts => ({
  requests: String(requests),
  errors: String(errors),
  duration_sum,
});

it("joins totals with each API's series", () => {
  const me = { method: "GET", path: "/api/v2/me" };
  const root = { method: "POST", path: "" };
  const stats = [
    { ...me, ...counts(10, 2, 1000), p95: 240.4, last_seen: "2026-12-05 10:20:00" },
    { ...root, ...counts(1, 0, 50), p95: 50, last_seen: "2026-12-05 09:10:00" },
  ];
  const series = [
    { ...me, ...counts(4, 0, 400), t: "2026-12-05 09:00:00" },
    { ...me, ...counts(6, 2, 600), t: "2026-12-05 10:00:00" },
  ];
  const { starts, apis } = toApiStats(PERIOD, { stats, series }, []);
  expect(starts).toHaveLength(24);
  expect(apis[0]).toMatchObject({
    method: "GET",
    path: "/api/v2/me",
    requests: 10,
    errors: 2,
    errorRate: 20,
    avgMs: 100,
    p95Ms: 240,
    lastSeenAt: Date.parse("2026-12-05T10:20:00Z"),
  });
  expect(apis[0]?.series.slice(-2)).toEqual([4, 6]);
  expect(apis[1]).toMatchObject({ path: "/", requests: 1, errorRate: 0 });
  expect(apis[1]?.series.every((requests) => requests === 0)).toBe(true);
});

it("folds IDs into one route and merges their totals, series and last seen", () => {
  const first = { method: "GET", path: "/task/8841/dessert" };
  const second = { method: "GET", path: "/task/9000/dessert" };
  const health = { method: "GET", path: "/health" };
  const stats = [
    { ...first, ...counts(6, 1, 600), p95: 200, last_seen: "2026-12-05 10:10:00" },
    { ...second, ...counts(4, 0, 200), p95: 80, last_seen: "2026-12-05 10:25:00" },
    { ...health, ...counts(2, 0, 20), p95: 10, last_seen: "2026-12-05 10:00:00" },
  ];
  const series = [
    { ...first, ...counts(6, 1, 600), t: "2026-12-05 09:00:00" },
    { ...second, ...counts(4, 0, 200), t: "2026-12-05 10:00:00" },
    { ...health, ...counts(2, 0, 20), t: "2026-12-05 10:00:00" },
  ];
  const { apis } = toApiStats(PERIOD, { stats, series }, []);
  expect(apis.map((api) => api.path)).toEqual(["/task/{id}/dessert", "/health"]);
  expect(apis[0]).toMatchObject({
    source: "Auto",
    groupId: null,
    requests: 10,
    errors: 1,
    errorRate: 10,
    avgMs: 80,
    p95Ms: 200,
    lastSeenAt: Date.parse("2026-12-05T10:25:00Z"),
  });
  expect(apis[0]?.series.slice(-2)).toEqual([6, 4]);
  expect(apis[1]).toMatchObject({ source: "Direct", p95Ms: 10 });
});

it("uses a saved group, and only from its start time when it was saved without regrouping", () => {
  const search = { method: "GET", path: "/task/search/dessert" };
  const stats = [{ ...search, ...counts(5, 0, 50), p95: 10, last_seen: "2026-12-05 10:20:00" }];
  const series = [
    { ...search, ...counts(2, 0, 20), t: "2026-12-05 08:00:00" },
    { ...search, ...counts(3, 0, 30), t: "2026-12-05 10:00:00" },
  ];
  const rule = {
    id: "pg_1",
    name: "Task desserts",
    method: "GET",
    kind: "pattern",
    pattern: "/task/{id}/dessert",
    appliesFrom: Date.parse("2026-12-05T10:15:00Z"),
  } as const;
  const later = toApiStats(PERIOD, { stats, series }, [rule]);
  expect(
    later.apis.map(({ path, source, groupName, requests }) => [path, source, groupName, requests]),
  ).toEqual([
    ["/task/{id}/dessert", "Direct", "Task desserts", 3],
    ["/task/search/dessert", "Direct", null, 2],
  ]);
  const always = toApiStats(PERIOD, { stats, series }, [{ ...rule, appliesFrom: 0 }]);
  expect(always.apis).toHaveLength(1);
  expect(always.apis[0]).toMatchObject({ requests: 5, groupId: "pg_1" });
});
