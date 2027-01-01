import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";

import { createProxyApp } from "../app";
import { published } from "./published-gateway";

export const proxyApp = createProxyApp();

/** Sends a request to the proxy Worker's app the way the runtime does, and waits for background work. */
export async function viaProxy(
  path: string,
  init?: RequestInit & { host?: string; duplex?: "half" },
): Promise<Response> {
  const origin = init?.host ? `http://${init.host}:5188` : "http://127.0.0.1:5188";
  const ctx = createExecutionContext();
  const { bindings } = await published();
  const res = await proxyApp.fetch(new Request(`${origin}${path}`, init), bindings, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}
