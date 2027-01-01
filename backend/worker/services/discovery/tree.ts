import type { Choice, Family } from "../../../db/schema";

/** Rates in percent with two decimals; null without traffic. */
export type Metrics = {
  requests: number;
  successRate: number | null;
  errorRate: number | null;
  avgMs: number | null;
};
export type ApiMetrics = Metrics & {
  id: string;
  method: string;
  path: string;
  source: Choice["source"];
};
export type GroupMetrics = Metrics & { apis: ApiMetrics[] };
export type Endpoint = { id: string; name: string };
export type EndpointTree = Endpoint & {
  groups: (Family & GroupMetrics)[];
  ungrouped: GroupMetrics;
};
/** The APIs of a team by endpoint and group. */
export type Tree = EndpointTree[];
