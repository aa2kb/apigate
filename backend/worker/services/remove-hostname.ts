import { logFailure } from "../log-failure";
import type { SaasClient } from "./cloudflare-saas";

/** Removes a hostname from Cloudflare. A failure is logged with the hostname's id and never stops the caller. */
export async function removeHostname(saas: SaasClient, hostnameId: string): Promise<void> {
  const failure = { operation: "domains.hostname.remove", fallback: undefined };
  await saas.remove(hostnameId).catch(logFailure({ ...failure, traceId: hostnameId }));
}
