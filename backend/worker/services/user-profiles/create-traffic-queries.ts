import { and, desc, gte, sql } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { gateways, integrations, userRequests } from "../../../db/schema";
import type { Detail } from "../../schemas-identity";
import type { TrendPoint } from "./build-trend";
import { endpointJoin, gatewayJoin, requestScope } from "./request-scope";
import type { TrafficWindow } from "./traffic-window";

const FIRST_ERROR_STATUS = 400;

/** Which requests of a traffic window to list. */
export type ActivityPage = {
  readonly isErrorsOnly: boolean;
  readonly limit: number;
  readonly offset: number;
};

type Totals = Pick<Detail, "average" | "endpoints" | "errorRate" | "requests">;

type TrafficQueries = {
  readonly activity: (tx: Db, page: ActivityPage) => PromiseLike<Detail["activity"]>;
  readonly totals: (tx: Db) => PromiseLike<Totals[]>;
  readonly trend: (tx: Db) => PromiseLike<TrendPoint[]>;
};

/** Makes the queries for the totals, the trend and the requests of a traffic window. */
export function createTrafficQueries({ start, where, width }: TrafficWindow): TrafficQueries {
  return {
    activity: (tx, { isErrorsOnly, limit, offset }) =>
      tx
        .select({
          ...requestScope,
          route: userRequests.route,
          status: userRequests.status,
          ms: userRequests.ms,
          at: userRequests.at,
        })
        .from(userRequests)
        .innerJoin(integrations, endpointJoin)
        .leftJoin(gateways, gatewayJoin)
        .where(and(where, isErrorsOnly ? gte(userRequests.status, FIRST_ERROR_STATUS) : undefined))
        .orderBy(desc(userRequests.at), desc(userRequests.requestId))
        .limit(limit)
        .offset(offset),
    totals: (tx) =>
      tx
        .select({
          requests: sql<number>`count(*)::int`,
          errorRate: sql<number>`coalesce(round(avg((${userRequests.status}>=400)::int)*100,2),0)::float8`,
          average: sql<number>`coalesce(round(avg(${userRequests.ms})),0)::float8`,
          endpoints: sql<number>`count(distinct ${userRequests.endpointId})::int`,
        })
        .from(userRequests)
        .where(where),
    trend: (tx) =>
      tx
        .select({
          bucket: sql<number>`cast((${userRequests.at}-${start}) / ${width} as integer)`,
          errors: sql<number>`sum((${userRequests.status}>=400)::int)::int`,
          count: sql<number>`count(*)::int`,
        })
        .from(userRequests)
        .where(where)
        .groupBy(sql`1`),
  };
}
