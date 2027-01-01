import { integrationOrigins } from "./cors";
import type { GatewayCall } from "./gateway-call";

/** A browser's CORS preflight carries no gateway key: it is answered for the browser origins the endpoint allows, and only for those. */
export async function answerPreflight({
  c,
  teamId,
  source,
}: GatewayCall): Promise<Response | null> {
  const origin = c.req.header("origin");
  const wanted = c.req.header("access-control-request-method");
  if (c.req.method !== "OPTIONS" || !origin || !wanted) return null;
  const found = await source.endpoint();
  const endpoint = found?.target;
  if (endpoint?.teamId !== teamId || !integrationOrigins(endpoint).includes(origin)) {
    return null;
  }
  const headers = new Headers({
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "access-control-max-age": "600",
    vary: "Origin, Access-Control-Request-Headers",
  });
  const requested = c.req.header("access-control-request-headers");
  if (requested) headers.set("access-control-allow-headers", requested);
  return new Response(null, { status: 204, headers });
}
