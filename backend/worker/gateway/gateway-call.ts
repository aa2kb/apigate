import type { Context } from "hono";

import type { Endpoint, Target } from "../directory/snapshot";
import type { AppEnv } from "../types";

/** What one answered call is recorded as. */
export type Usage = {
  teamId: string;
  gatewayId: string;
  endpointId: string;
  requestId: string;
  keyId: string;
  connectionId: string | null;
  at: number;
  ms: number;
  path: string;
  status: number;
};

/** A call and its body, for the identity rules. The body is null when it was streamed. */
export type ObservedRequest = { req: Request; body: ArrayBuffer | null; endpoint: Endpoint };

/** A valid key of the gateway. A key that is limited to another endpoint does not reach the called one. */
export type VerifiedKey = { id: string; reachesEndpoint: boolean };

/** Where the settings of a called endpoint come from: the database or the published directory. */
export type Source = {
  attached: boolean;
  verify: (raw: string) => Promise<VerifiedKey | null>;
  endpoint: () => Endpoint | Promise<Endpoint | undefined> | undefined;
  record: (usage: Usage, observed: ObservedRequest) => Promise<void>;
};

/** One call to an endpoint's router URL. */
export type GatewayCall = {
  c: Context<AppEnv>;
  source: Source;
  teamId: string;
  gatewayId: string;
  integrationId: string;
  path: string;
  /** Made before any rule runs: the logs, x-gateway-request-id and both directions' rules share it. */
  requestId: string;
  started: number;
};

/** The answer to a call, and what the request log says about it. */
export type Outcome = {
  res: Response;
  keyId: string | null;
  code: string | null;
  endpoint: Target | null;
};
