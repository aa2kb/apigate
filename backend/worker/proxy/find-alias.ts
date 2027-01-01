import type { Snapshot, Target } from "../directory/snapshot";

type Alias = { integrationId: string; prefix: string };

function matchesMethod({ routeMethod }: Target, method: string): boolean {
  return (
    routeMethod === "ANY" || routeMethod === method || (method === "HEAD" && routeMethod === "GET")
  );
}

/** The endpoint whose own route path takes this request. The longest route path wins. */
export function findAlias(
  { endpoints }: Snapshot,
  { path, method }: { path: string; method: string },
): Alias | null {
  let alias: Alias | null = null;
  for (const { target } of endpoints) {
    const prefix = target.routePath;
    if (!prefix || (path !== prefix && !path.startsWith(`${prefix}/`))) continue;
    if (!matchesMethod(target, method) || prefix.length <= (alias?.prefix.length ?? 0)) continue;
    alias = { integrationId: target.id, prefix };
  }
  return alias;
}
