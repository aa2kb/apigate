import type { Choice, Decision, Decisions } from "../../../db/schema";
import type { EndpointTree, Tree } from "./tree";

function rememberEndpoint({ id, groups }: EndpointTree, state: Decisions): Decision {
  // Only the current day's pattern matches need a snapshot for pause.
  // Manual, AI and explicit exclusions are durable even after traffic stops.
  const durable = Object.entries(state.endpoints[id]?.choices ?? {}).filter(
    ([, choice]) => !state.enabled || choice.source !== "Pattern",
  );
  const current = groups.flatMap((group) =>
    group.apis.map((api): [string, Choice] => [api.id, { groupId: group.id, source: api.source }]),
  );
  return {
    groups: groups.map((group) => ({ id: group.id, prefix: group.prefix, name: group.name })),
    choices: Object.fromEntries([...durable, ...current]),
  };
}

/** Keeps the groups and choices that a tree shows, so they stay when grouping is paused. */
export function rememberDecisions(state: Decisions, tree: Tree): void {
  for (const endpoint of tree) {
    state.endpoints[endpoint.id] = rememberEndpoint(endpoint, state);
  }
}
