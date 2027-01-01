import type { Credential, Endpoint, Target } from "../directory/snapshot";
import { getProvider } from "../providers/registry";
import { isStaticProvider } from "../providers/static-provider";
import type { StaticProvider } from "../providers/static-provider";
import type { OAuthProvider } from "../providers/types";
import { isAllowedDestination } from "../services/connections/is-allowed-destination";
import { acceptsMethod } from "../services/integrations/accepts-method";
import { endpointStatus } from "../services/integrations/endpoint-status";
import { isSafePath } from "./is-safe-path";
import type { Refusal, Step } from "./refusal";

/** How a call is signed for its destination. */
export type Signer =
  | { kind: "none" }
  | { kind: "static"; connection: Credential; provider: StaticProvider }
  | { kind: "oauth"; connection: Credential; provider: OAuthProvider };

type Destination = { upstreamUrl: string; signer: Signer };

const unusable = (code: string, message: string): { ok: false; refusal: Refusal } => ({
  ok: false,
  refusal: { status: 409, code, message },
});

function findUpstream({ target, connection }: Endpoint): Step<string> {
  if (
    connection &&
    (connection.id !== target.connectionId || connection.teamId !== target.teamId)
  ) {
    return unusable("not_connected", "Mismatched connection");
  }
  const status = endpointStatus(target, connection);
  if (status !== "connected" || !target.upstreamUrl) {
    return unusable(
      status === "needs_reconnect" ? "needs_reconnect" : "not_connected",
      "This endpoint isn't connected",
    );
  }
  return { ok: true, value: target.upstreamUrl };
}

function checkRequest(target: Target, method: string, path: string): Refusal | null {
  if (!acceptsMethod(target.routeMethod, method)) {
    return {
      status: 405,
      code: "method_not_allowed",
      message: `This endpoint only accepts ${target.routeMethod}`,
      headers: { allow: target.routeMethod },
    };
  }
  if (isSafePath(path)) return null;
  return { status: 400, code: "invalid_request", message: "Path may not contain '..'" };
}

function findSigner(connection: Credential): Signer | null {
  const { provider: id } = connection;
  if (isStaticProvider(id)) return { kind: "static", connection, provider: id };
  const provider = getProvider(id);
  return provider ? { kind: "oauth", connection, provider } : null;
}

/** Checks that the endpoint takes this request, and that its connection may be used for its destination. */
export function resolveDestination(
  endpoint: Endpoint,
  { method, path }: { method: string; path: string },
): Step<Destination> {
  const upstream = findUpstream(endpoint);
  if (!upstream.ok) return upstream;
  const refusal = checkRequest(endpoint.target, method, path);
  if (refusal) return { ok: false, refusal };
  const upstreamUrl = upstream.value;
  const { connection } = endpoint;
  if (!connection) return { ok: true, value: { upstreamUrl, signer: { kind: "none" } } };
  const signer = findSigner(connection);
  if (!signer) return unusable("not_connected", "Unknown provider");
  // A connection can only be used for the destination it allows.
  if (!isAllowedDestination(connection, upstreamUrl)) {
    return unusable(
      "destination_not_allowed",
      "This connection isn't allowed for this destination",
    );
  }
  return { ok: true, value: { upstreamUrl, signer } };
}
