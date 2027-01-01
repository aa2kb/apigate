import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";

import { published } from "./published-gateway";
import { proxyApp } from "./via-proxy";
import type { Analytics } from "./with-analytics";

/** Sends a request through the proxy; `settled` waits for its background work, such as the request log. */
export async function throughProxy(
  proxyEnv: Analytics,
  path: string,
  init: RequestInit & { host: string },
): Promise<{ res: Response; settled: () => ReturnType<typeof waitOnExecutionContext> }> {
  const ctx = createExecutionContext();
  const { bindings } = await published(proxyEnv.bindings);
  const res = await proxyApp.fetch(
    new Request(`http://${init.host}:5188${path}`, init),
    bindings,
    ctx,
  );
  return { res, settled: async () => waitOnExecutionContext(ctx) };
}
