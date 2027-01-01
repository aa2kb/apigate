import type { Choice, Decisions, Family } from "../../../db/schema";
import { METHOD_CHOICES } from "../../lib/path-groups";
import type { EndpointTree, Tree } from "../discovery/tree";
import { sanitizePath } from "./sanitize-path";

/** Most routes in one review. */
export const REVIEW_CAP = 12;
const MAX_TARGETS = 8;
const METHODS: ReadonlySet<string> = new Set(METHOD_CHOICES);

/** An ungrouped route and the groups it can go to. Only `input` is sent to the model. */
export type Candidate = {
  endpoint: string;
  id: string;
  targets: Family[];
  input: { template: string; requests: number; prefixes: string[] };
};

function candidatesOf(
  { id: endpoint, groups, ungrouped }: EndpointTree,
  choices: Partial<Record<string, Choice>>,
): Candidate[] {
  const targets = groups
    .filter(({ prefix }) => sanitizePath(prefix) === prefix)
    .slice(0, MAX_TARGETS);
  if (targets.length === 0) return [];
  const prefixes = targets.map(({ prefix }) => prefix);
  return ungrouped.apis.flatMap(({ id, method, path, requests }) => {
    const template = sanitizePath(path);
    if (choices[id] || !template || !METHODS.has(method)) return [];
    return [
      { endpoint, id, targets, input: { template: `${method} ${template}`, requests, prefixes } },
    ];
  });
}

/** Routes nobody has decided on yet, busiest first per endpoint: one more than a review takes when there are more. */
export function pickCandidates(tree: Tree, state: Decisions): Candidate[] {
  return tree
    .flatMap((endpoint) => candidatesOf(endpoint, state.endpoints[endpoint.id]?.choices ?? {}))
    .slice(0, REVIEW_CAP + 1);
}
