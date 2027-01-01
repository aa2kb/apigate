/** Totals of a group of calls. One saved row can stand for several calls, so each row is weighted. */
export const METRIC_COLUMNS = [
  "SUM(_sample_interval) AS requests",
  "SUM(IF(double2 >= 400, _sample_interval, 0)) AS errors",
  "SUM(_sample_interval * double1) AS duration_sum",
] as const;

/** A route: HTTP method and path. */
export const ROUTE_COLUMNS = ["blob3 AS method", "blob6 AS path"] as const;
