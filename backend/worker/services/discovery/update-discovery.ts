import type { Db } from "../../../db/client";
import { HttpError } from "../../lib/errors";
import { logFailure } from "../../log-failure";
import type { AnalyticsEnv } from "../analytics";
import { observeApis } from "../discovery";
import { changeDecisions } from "./change-decisions";
import type { Edit } from "./change-decisions";
import { loadDecisions } from "./load-decisions";
import type { Snapshot } from "./load-decisions";
import { saveDecisions } from "./save-decisions";
import type { Tree } from "./tree";

type Services = { db: Db; env: AnalyticsEnv };

/**
 * What to keep when grouping is paused. A team can always opt out during an analytics outage:
 * the last saved decisions stay if we cannot take a complete snapshot before pausing.
 */
async function treeBeforePause(services: Services, snapshot: Snapshot): Promise<Tree> {
  const { teamId } = snapshot;
  const report = await observeApis(services, snapshot).catch(
    logFailure({ operation: "discovery.observe", fallback: null, traceId: teamId }),
  );
  return report?.available && !report.truncated ? report.endpoints : [];
}

async function currentTree(
  services: Services,
  snapshot: Snapshot,
  edit: Exclude<Edit, { enabled: boolean }>,
): Promise<Tree> {
  const { integrationId } = edit;
  const { truncated, endpoints } = await observeApis(services, snapshot, { integrationId });
  if (truncated && !("routeIds" in edit)) {
    throw new HttpError(409, "incomplete", "Too many routes to update safely.");
  }
  return endpoints;
}

/** Applies one edit to a team's decisions and saves them. */
export async function updateDiscovery(
  services: Services,
  teamId: string,
  edit: Edit,
): Promise<void> {
  const snapshot = await loadDecisions(services.db, teamId);
  let tree: Tree = [];
  if (!("enabled" in edit)) {
    tree = await currentTree(services, snapshot, edit);
  } else if (!edit.enabled && snapshot.state.enabled) {
    tree = await treeBeforePause(services, snapshot);
  }
  changeDecisions(snapshot.state, tree, edit);
  await saveDecisions(services.db, snapshot);
}
