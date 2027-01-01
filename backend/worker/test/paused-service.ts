import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect } from "vitest";

import { forwardToExistingApp } from "../bridge";
import type { Bindings } from "../types";
import { TEST_ORIGIN } from "./request";

/** The test bindings of a service that is in its read-only window. */
export function pausedBindings(extra: Record<string, unknown> = {}): Bindings {
  return { ...env, APIGATE_READ_ONLY: "true", ...extra } as unknown as Bindings;
}

/** Sends a request to the service while writes are paused and waits for its background work. */
export async function requestPaused(path: string, method = "GET", as?: string): Promise<Response> {
  const ctx = createExecutionContext();
  const headers = as === undefined ? {} : { Authorization: as };
  const call = new Request(TEST_ORIGIN + path, { method, headers });
  const res = await forwardToExistingApp(call, pausedBindings(), ctx);
  await waitOnExecutionContext(ctx);
  if (!res) throw new Error("Unexpected fallthrough");
  return res;
}

/** Checks for the answer that asks clients to try again after the read-only window. */
export function expectUnavailable(res: Response): void {
  expect(res.status).toBe(503);
  expect(res.headers.get("Retry-After")).toBe("60");
  expect(res.headers.get("Cache-Control")).toBe("no-store");
}
