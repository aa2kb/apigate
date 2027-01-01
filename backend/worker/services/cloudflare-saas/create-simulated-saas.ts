import { randomId } from "../../lib/ids";
import type { SaasClient, SaasHostname } from "./model";

async function activeHostname(id: string): Promise<SaasHostname> {
  // Model the asynchronous provider boundary even when no network call is needed.
  await Promise.resolve();
  return { id, status: "active", sslStatus: "active", errors: [] };
}

/** Local stand-in: hostnames are active immediately. */
export function createSimulatedSaas(): SaasClient {
  return {
    create: async () => activeHostname(`sim_${randomId(16)}`),
    get: activeHostname,
    remove: async () => {
      // There is no remote state to delete in the local simulation.
    },
  };
}
