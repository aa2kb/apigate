import type { Endpoint } from "../directory/snapshot";
import type { GatewayCall } from "./gateway-call";
import { gatewayKeyFrom } from "./gateway-key-from";
import type { Refusal } from "./refusal";

type Caller =
  | { ok: true; keyId: string; endpoint: Endpoint }
  | { ok: false; keyId: string | null; refusal: Refusal };

const unauthorized = (message: string): Caller => ({
  ok: false,
  keyId: null,
  refusal: { status: 401, code: "unauthorized", message },
});

const unknownEndpoint = (keyId: string): Caller => ({
  ok: false,
  keyId,
  refusal: { status: 404, code: "not_found", message: "Endpoint not found" },
});

/** Checks the caller's gateway key, then loads the endpoint it calls. */
export async function identifyCaller(call: GatewayCall): Promise<Caller> {
  const { c, source, teamId, integrationId } = call;
  const rawKey = gatewayKeyFrom(c.req.raw.headers);
  if (!rawKey) return unauthorized("Send a gateway key: Authorization: Bearer sgw_…");
  const key = await source.verify(rawKey);
  if (!key) return unauthorized("Invalid or expired gateway key for this endpoint");
  if (!source.attached) return unknownEndpoint(key.id);
  const endpoint = await source.endpoint();
  return endpoint?.target.teamId === teamId && endpoint.target.id === integrationId
    ? { ok: true, keyId: key.id, endpoint }
    : unknownEndpoint(key.id);
}
