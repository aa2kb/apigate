import type { Decision, Decisions } from "../../../db/schema";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { requirePresent } from "../../lib/require-present";
import { isUnderPrefix } from "./is-under-prefix";
import { rememberDecisions } from "./remember-decisions";
import type { EndpointTree, Tree } from "./tree";

type NewGroup = {
  integrationId: string;
  name: string;
  prefix: string;
  includeExisting?: boolean | undefined;
};
type Assignment = { integrationId: string; groupId: string; routeIds: string[] };
export type Edit = { enabled: boolean } | NewGroup | Assignment;

function addGroup(decision: Decision, endpoint: EndpointTree, edit: NewGroup): void {
  const prefix = edit.prefix.replace(/\/+$/, "");
  const name = edit.name.toLowerCase();
  if (
    decision.groups.some((group) => group.name.toLowerCase() === name || group.prefix === prefix)
  ) {
    throw conflict("This endpoint already has a group with that name or prefix.");
  }
  decision.groups.push({ id: prefix, name: edit.name, prefix });
  for (const { id, path } of endpoint.ungrouped.apis) {
    if (isUnderPrefix(path, prefix)) {
      decision.choices[id] = edit.includeExisting
        ? { groupId: prefix, source: "Manual" }
        : { groupId: null, source: "Ungrouped" };
    }
  }
}

function assignRoutes(
  decision: Decision,
  endpoint: EndpointTree,
  { groupId, routeIds }: Assignment,
): void {
  if (!decision.groups.some((group) => group.id === groupId)) throw notFound("API group");
  const ungrouped = new Set(endpoint.ungrouped.apis.map((api) => api.id));
  if (!routeIds.every((id) => ungrouped.has(id))) {
    throw badRequest("Select only current ungrouped APIs on this endpoint.");
  }
  for (const id of routeIds) decision.choices[id] = { groupId, source: "Manual" };
}

/** Applies an edit to the decisions. An edit wins over a review that is still running. */
export function changeDecisions(state: Decisions, tree: Tree, edit: Edit): void {
  if (state.review.status === "Running") state.review.status = "Interrupted";
  rememberDecisions(state, tree);
  if ("enabled" in edit) {
    state.enabled = edit.enabled;
    return;
  }
  const endpoint = tree.find((candidate) => candidate.id === edit.integrationId);
  if (!endpoint) throw notFound("Endpoint");
  const decision = requirePresent(state.endpoints[endpoint.id], "endpoint decisions");
  if ("prefix" in edit) addGroup(decision, endpoint, edit);
  else assignRoutes(decision, endpoint, edit);
}
