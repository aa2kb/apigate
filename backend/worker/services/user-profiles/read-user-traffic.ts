import { and, eq, gte } from "drizzle-orm";

import { transaction } from "../../../db/client";
import type { Db } from "../../../db/client";
import { profileFields } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import type { Detail } from "../../schemas-identity";
import { buildTrend } from "./build-trend";
import { createTrafficQueries } from "./create-traffic-queries";
import type { TrafficWindow } from "./traffic-window";

/** One of the traffic views of a profile, and which part of it to read. */
export type TrafficRequest = {
  readonly section: "activity" | "totals" | "trend";
  readonly teamId: string;
  readonly profileId: string;
  /** The oldest moment the team still keeps. */
  readonly since: number;
  readonly window: TrafficWindow;
  readonly isErrorsOnly: boolean;
  readonly offset: number;
};

type Traffic = Partial<Omit<Detail, "days" | "user">> & { next?: number | null };

const PAGE_SIZE = 25;

/** Finds the retained identity of a profile without reading its encrypted fields. */
function selectIdentity(
  tx: Db,
  { profileId, since, teamId }: TrafficRequest,
): PromiseLike<{ id: string }[]> {
  return tx
    .select({ id: profileFields.profileId })
    .from(profileFields)
    .where(
      and(
        eq(profileFields.teamId, teamId),
        eq(profileFields.profileId, profileId),
        eq(profileFields.field, "id"),
        gte(profileFields.at, since),
      ),
    )
    .limit(1);
}

function requireIdentity(found: readonly unknown[]): void {
  if (found.length === 0) throw notFound("User profile");
}

/** Reads one traffic view of a profile. Throws when the team no longer keeps its identity. */
export async function readUserTraffic(db: Db, request: TrafficRequest): Promise<Traffic> {
  const { isErrorsOnly, offset, section, window } = request;
  const queries = createTrafficQueries(window);
  switch (section) {
    case "activity": {
      const page = { isErrorsOnly, limit: PAGE_SIZE + 1, offset };
      const [found, rows] = await transaction(
        db,
        (tx) => [selectIdentity(tx, request), queries.activity(tx, page)],
        "snapshot",
      );
      requireIdentity(found);
      const next = rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null;
      return { activity: rows.slice(0, PAGE_SIZE), next };
    }
    case "totals": {
      const [found, [totals]] = await transaction(
        db,
        (tx) => [selectIdentity(tx, request), queries.totals(tx)],
        "snapshot",
      );
      requireIdentity(found);
      return { ...totals };
    }
    case "trend": {
      const [found, points] = await transaction(
        db,
        (tx) => [selectIdentity(tx, request), queries.trend(tx)],
        "snapshot",
      );
      requireIdentity(found);
      return { trend: buildTrend(points, window) };
    }
  }
}
