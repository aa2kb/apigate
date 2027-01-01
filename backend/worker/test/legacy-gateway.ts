import { projections } from "../directory/projections";
import { sealSnapshot } from "../directory/seal-snapshot";
import { directoryKey } from "../directory/snapshot";
import type { Bindings } from "../types";

/** Load the team's legacy gateway and encode the same record the publisher writes to KV. */
export async function legacyGateway(
  env: Bindings,
  teamId: string,
): Promise<{ address: string; sealed: string; gatewayId: string }> {
  const address = await directoryKey(`legacy:${teamId}`);
  const record = (await projections(env)).records.get(address);
  if (!record) throw new Error("Missing legacy gateway");
  const sealed = await sealSnapshot(env, address, record);
  return { address, sealed, gatewayId: record.gatewayId };
}
