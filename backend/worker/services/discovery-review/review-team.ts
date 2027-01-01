import type { Db } from "../../../db/client";
import type { Decisions } from "../../../db/schema";
import { requirePresent } from "../../lib/require-present";
import { DAY } from "../../lib/time";
import type { Bindings } from "../../types";
import { writeLog } from "../../write-log";
import { observeApis } from "../discovery";
import { loadDecisions } from "../discovery/load-decisions";
import type { Snapshot } from "../discovery/load-decisions";
import { rememberDecisions } from "../discovery/remember-decisions";
import { saveDecisions } from "../discovery/save-decisions";
import { askForMatches } from "./ask-for-matches";
import { pickCandidates, REVIEW_CAP } from "./pick-candidates";
import type { Candidate } from "./pick-candidates";

type ReviewEnv = Pick<Bindings, "CF_ACCOUNT_ID" | "CF_ANALYTICS_TOKEN" | "OPENAI_API_KEY">;
type Run = { now: number; fetcher?: typeof fetch };

const dayOf = (at: number): number => Math.floor(at / DAY);

/** Whether the switch is on and there was no review today. */
function isDue({ enabled, review }: Decisions, now: number): boolean {
  return enabled && (review.at === null || dayOf(review.at) < dayOf(now));
}

/** Saves what the model chose and returns how many routes got a group. */
function applyMatches(state: Decisions, batch: Candidate[], matches: (string | null)[]): number {
  let assigned = 0;
  for (const [index, route] of batch.entries()) {
    const family = route.targets.find(({ prefix }) => prefix === matches[index]);
    const decision = requirePresent(state.endpoints[route.endpoint], "endpoint decisions");
    decision.choices[route.id] = family
      ? { groupId: family.id, source: "AI" }
      : { groupId: null, source: "Ungrouped" };
    if (family) assigned += 1;
  }
  return assigned;
}

async function assignByModel(
  { teamId, state }: Snapshot,
  candidates: Candidate[],
  model: Parameters<typeof askForMatches>[0],
): Promise<void> {
  const batch = candidates.slice(0, REVIEW_CAP);
  try {
    const matches = await askForMatches(
      model,
      batch.map((route) => route.input),
    );
    state.review.assigned = applyMatches(state, batch, matches);
    state.review.reviewed = batch.length;
    state.review.status = candidates.length > REVIEW_CAP ? "Capped" : "Complete";
  } catch (error) {
    state.review.status = "Failed";
    writeLog({ level: "error", operation: "discovery.review", error, traceId: teamId });
  }
}

/** Once a day, asks the model to put a team's busiest undecided routes in one of its groups. */
export async function reviewTeam(
  { db, env }: { db: Db; env: ReviewEnv },
  teamId: string,
  { now, fetcher }: Run,
): Promise<void> {
  const snapshot = await loadDecisions(db, teamId);
  const { state } = snapshot;
  if (!isDue(state, now)) return;
  const { available, truncated, endpoints } = await observeApis({ db, env }, snapshot);
  state.review = { at: now, reviewed: 0, assigned: 0, status: "Unavailable" };
  if (!available || truncated) {
    if (truncated) state.review.status = "Partial traffic";
    await saveDecisions(db, snapshot);
    return;
  }
  rememberDecisions(state, endpoints);
  const candidates = pickCandidates(endpoints, state);
  const apiKey = env.OPENAI_API_KEY;
  if (candidates.length === 0) state.review.status = "Skipped";
  else if (apiKey) state.review.status = "Running";
  await saveDecisions(db, snapshot);
  if (candidates.length === 0 || !apiKey) return;
  await assignByModel(snapshot, candidates, { apiKey, fetcher });
  // A manual edit made during inference wins. Never write an obsolete tree back.
  await saveDecisions(db, snapshot);
}
