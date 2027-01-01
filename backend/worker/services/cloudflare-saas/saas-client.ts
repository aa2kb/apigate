import { HttpError } from "../../lib/errors";
import type { Bindings } from "../../types";
import { createCloudflareSaas } from "./create-cloudflare-saas";
import { createSimulatedSaas } from "./create-simulated-saas";
import type { SaasClient } from "./model";

/** The client for this environment; fails clearly when production isn't configured. */
export function saasClient(
  env: Pick<Bindings, "SAAS_MODE" | "CF_ZONE_ID" | "CF_SAAS_TOKEN">,
): SaasClient {
  if (env.SAAS_MODE === "simulate") return createSimulatedSaas();
  if (!env.CF_SAAS_TOKEN || !env.CF_ZONE_ID) {
    throw new HttpError(502, "not_configured", "Custom domains aren't set up on this server");
  }
  return createCloudflareSaas(env.CF_SAAS_TOKEN, env.CF_ZONE_ID);
}
