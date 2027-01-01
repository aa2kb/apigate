import type { Choice, Decision, Decisions, Family } from "../../../db/schema";
import { sha256Hex } from "../../lib/hash";
import { groupBy } from "../analytics/group-by";
import type { DiscoveryRow } from "./discovery-sql";
import { findFamily } from "./find-family";
import { foldRoutes } from "./fold-routes";
import type { CountedRoute, RouteScope } from "./fold-routes";
import { isUnderPrefix } from "./is-under-prefix";
import { measureGroup } from "./measure-group";
import type { AssignedRoute } from "./measure-group";
import type { Endpoint, EndpointTree, Tree } from "./tree";

/** Saved groups and the ones the routes suggest, most specific prefix first. */
function listFamilies(saved: Family[], suggested: Family[]): Family[] {
  const families = new Map<string, Family>();
  for (const family of [...saved, ...suggested]) {
    if (!families.has(family.id)) families.set(family.id, family);
  }
  return [...families.values()].toSorted(
    (one, other) =>
      other.prefix.length - one.prefix.length || one.prefix.localeCompare(other.prefix),
  );
}

function choiceByPrefix(path: string, families: Family[]): Choice {
  const family = families.find(({ prefix }) => isUnderPrefix(path, prefix));
  return family
    ? { groupId: family.id, source: "Pattern" }
    : { groupId: null, source: "Ungrouped" };
}

async function buildEndpoint(
  endpoint: Endpoint,
  routes: CountedRoute[],
  { enabled, decision }: { enabled: boolean; decision: Decision | undefined },
): Promise<EndpointTree> {
  const suggested = enabled ? routes.flatMap(({ path }) => findFamily(path) ?? []) : [];
  const families = listFamilies(decision?.groups ?? [], suggested);
  const assigned = await Promise.all(
    routes.map(async (route): Promise<AssignedRoute> => {
      const id = await sha256Hex(`${endpoint.id}:${route.method} ${route.path}`);
      const choice = decision?.choices[id] ?? choiceByPrefix(route.path, enabled ? families : []);
      return { ...route, ...choice, id };
    }),
  );
  const called = assigned.filter((route) => route.counts.requests);
  const groups = groupBy(called, (route) => route.groupId);
  return {
    ...endpoint,
    groups: families.map((family) => ({
      ...family,
      ...measureGroup(groups.get(family.id) ?? []),
    })),
    ungrouped: measureGroup(groups.get(null) ?? []),
  };
}

/** Sorts the calls of each endpoint into routes and groups: saved decisions first, then prefixes. */
export async function buildTree(
  { state, ...scope }: RouteScope & { state: Decisions },
  endpoints: Endpoint[],
  rows: DiscoveryRow[],
): Promise<Tree> {
  const byEndpoint = groupBy(rows, (row) => row.endpoint);
  return Promise.all(
    endpoints.map(async (endpoint) => {
      const routes = foldRoutes(byEndpoint.get(endpoint.id) ?? [], scope);
      const decision = state.endpoints[endpoint.id];
      return buildEndpoint(endpoint, routes, { enabled: state.enabled, decision });
    }),
  );
}
