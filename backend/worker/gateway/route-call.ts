import type { Context } from "hono";

import { defaultGatewayId } from "../lib/default-gateway-id";
import { apiError } from "../lib/errors";
import { isId } from "../lib/is-id";
import { randomId } from "../lib/random-id";
import { now } from "../lib/time";
import type { AppEnv } from "../types";
import { answerCaller } from "./answer-caller";
import { answerPreflight } from "./answer-preflight";
import { forwardCall } from "./forward-call";
import type { GatewayCall, Source } from "./gateway-call";
import { routerTarget } from "./router-target";

const REQUEST_ID_LENGTH = 12;

/**
 * ANY /{teamId}/{integrationId}/api/router/* on apigate.dev, /{integrationId}/api/router/* on a team domain
 * or custom domain, or an endpoint's own route path on a team domain — forwards to the upstream, then logs the call.
 */
export async function routeCall(
  c: Context<AppEnv>,
  sourceFor: (teamId: string, gatewayId: string, integrationId: string) => Promise<Source> | Source,
): Promise<Response> {
  const started = now();
  const { teamId, integrationId, prefix } = routerTarget(c);
  if (!isId("tm", teamId) || !isId("in", integrationId)) {
    return c.json(apiError("not_found", "Endpoint not found"), 404);
  }
  const gatewayId = c.var.hostGatewayId ?? defaultGatewayId(teamId);
  const source = await sourceFor(teamId, gatewayId, integrationId);
  const call: GatewayCall = {
    c,
    source,
    teamId,
    gatewayId,
    integrationId,
    path: c.req.path.slice(prefix.length) || "/",
    requestId: randomId(REQUEST_ID_LENGTH),
    started,
  };
  const preflight = source.attached ? await answerPreflight(call) : null;
  return preflight ?? answerCaller(call, await forwardCall(call));
}
