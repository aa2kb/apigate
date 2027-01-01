import { transaction } from "../../../db/client";
import { notFound } from "../../lib/errors";
import { DAY } from "../../lib/time";
import type { Detail, Profile } from "../../schemas-identity";
import { buildTrend } from "./build-trend";
import { createTrafficQueries } from "./create-traffic-queries";
import type { ProfileSource } from "./profile-source";
import { readProfiles } from "./read-profiles";
import { readRetentionDays } from "./read-retention-days";
import { readUserTraffic } from "./read-user-traffic";
import type { TrafficRequest } from "./read-user-traffic";
import { createTrafficWindow } from "./traffic-window";

type Filters = {
  readonly range?: string | undefined;
  readonly errorsOnly?: string | undefined;
  readonly offset?: number | undefined;
  /** The one part to read. Without it the whole profile is read. */
  readonly section?: "profile" | TrafficRequest["section"] | undefined;
};
type Projection = Partial<Detail> & { days: number; next?: number | null };

const RECENT_REQUESTS = 100;

async function readProfile(
  source: ProfileSource,
  profileId: string,
  since: number,
): Promise<Profile> {
  const [user] = await readProfiles(source, [profileId], since);
  if (!user) throw notFound("User profile");
  return user;
}

async function readWholeProfile(
  source: ProfileSource,
  days: number,
  { isErrorsOnly, offset, profileId, since, window }: Omit<TrafficRequest, "section">,
): Promise<Projection> {
  const queries = createTrafficQueries(window);
  const page = { isErrorsOnly, limit: RECENT_REQUESTS, offset };
  const [[user], [[totals], points, activity]] = await Promise.all([
    readProfiles(source, [profileId], since),
    transaction(
      source.db,
      (tx) => [queries.totals(tx), queries.trend(tx), queries.activity(tx, page)],
      "snapshot",
    ),
  ]);
  if (!user) throw notFound("User profile");
  return { user, days, ...totals, trend: buildTrend(points, window), activity };
}

/** Reads a user's profile and traffic, or only the section that the filters name. */
export async function userDetail(
  source: ProfileSource,
  profileId: string,
  filters: Filters,
): Promise<Projection> {
  const time = Date.now();
  const { db, teamId } = source;
  const days = await readRetentionDays(db, teamId);
  const { offset = 0, range, section } = filters;
  const since = time - days * DAY;
  if (section === "profile") return { days, user: await readProfile(source, profileId, since) };
  const request = {
    teamId,
    profileId,
    since,
    window: createTrafficWindow({ teamId, profileId, range, since, time }),
    isErrorsOnly: filters.errorsOnly === "true",
    offset,
  };
  if (section) return { days, ...(await readUserTraffic(db, { ...request, section })) };
  return readWholeProfile(source, days, request);
}
