import type { Context } from "hono";

import { hostOrigin } from "../../lib/host-origin";
import { requirePresent } from "../../lib/require-present";
import { listGateways } from "../../services/gateways";
import type { AppEnv } from "../../types";

/** Prefer the default gateway, then the oldest assignment. Detached endpoints retain the legacy URL. */
export async function routerOrigins(c: Context<AppEnv>): Promise<(id: string) => string> {
  const gateways = await listGateways(c.var.db, c.var.team.id, { base: c.env.GATEWAY_BASE_DOMAIN });
  const primary = gateways.find((gateway) => gateway.isDefault);
  const hosts = new Map<string, string>();
  for (const gateway of gateways) {
    for (const id of gateway.endpointIds) {
      if (gateway.isDefault || !hosts.has(id)) hosts.set(id, gateway.primaryHost);
    }
  }
  return (id: string): string =>
    hostOrigin(
      c.env.PUBLIC_URL,
      hosts.get(id) ?? requirePresent(primary, "default gateway").primaryHost,
    );
}
