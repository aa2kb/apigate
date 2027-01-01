import { and, eq, gte, lt } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { userRequests } from "../../../db/schema";
import { DAY } from "../../lib/time";

/** A user's requests over the last day by hour, or over the last week by day. */
export type TrafficWindow = {
  /** When the first point of the trend starts. */
  readonly start: number;
  /** How many points the trend has. */
  readonly size: number;
  /** How long one point lasts, in milliseconds. */
  readonly width: number;
  readonly where: SQL | undefined;
};

type TrafficSelection = {
  readonly teamId: string;
  readonly profileId: string;
  readonly range: string | undefined;
  /** The oldest moment the team still keeps. */
  readonly since: number;
  readonly time: number;
};

const HOURS_PER_DAY = 24;
const DAYS_PER_WEEK = 7;

/** Selects the requests of one profile that a traffic view covers. */
export function createTrafficWindow(selection: TrafficSelection): TrafficWindow {
  const { teamId, profileId, range, since, time } = selection;
  const isDay = range === "24h";
  const duration = (isDay ? 1 : DAYS_PER_WEEK) * DAY;
  const size = isDay ? HOURS_PER_DAY : DAYS_PER_WEEK;
  const start = time - duration;
  const where = and(
    eq(userRequests.teamId, teamId),
    eq(userRequests.profileId, profileId),
    gte(userRequests.at, Math.max(start, since)),
    lt(userRequests.at, time + 1),
  );
  return { start, size, width: duration / size, where };
}
