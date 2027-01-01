import { createApp, FALLTHROUGH_HEADER } from "./app";
import { bindingsFrom } from "./bindings";

const app = createApp({ bridge: true });

/** What the bridge needs from the request context; Void's and Wrangler's ExecutionContext types differ slightly. */
type RequestContext = NonNullable<Parameters<typeof app.fetch>[2]>;

/** The existing app's response, or null when the path is not its own (Void handles it). */
export async function forwardToExistingApp(
  request: Request,
  env: unknown,
  ctx: RequestContext,
): Promise<Response | null> {
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const response = await app.fetch(hasBody ? request.clone() : request, bindingsFrom(env), ctx);
  return response.headers.has(FALLTHROUGH_HEADER) ? null : response;
}
