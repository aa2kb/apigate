import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { forwardToExistingApp } from "./bridge";

/** Runs one request through the bridge (middleware/01.existing-app.ts) and returns its answer, or null when Void serves it. */
async function bridge(path: string, init?: RequestInit): Promise<Response | null> {
  const ctx = createExecutionContext();
  const response = await forwardToExistingApp(
    new Request(`http://127.0.0.1:5188${path}`, init),
    env,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

describe("bridge to the existing app", () => {
  it("answers API routes", async () => {
    const response = await bridge("/api/health");
    expect(response?.status).toBe(200);
  });

  it("keeps the JSON 404 for unknown API paths", async () => {
    const response = await bridge("/api/does-not-exist");
    expect(response?.status).toBe(404);
    expect(await response?.json()).toEqual({
      error: { code: "not_found", message: "Route not found" },
    });
  });

  it("answers the spec and llms.txt, and leaves the static docs pages to Void", async () => {
    for (const path of ["/api/openapi.json", "/llms.txt"]) {
      expect((await bridge(path))?.status, path).toBe(200);
    }
    expect(await bridge("/docs/")).toBeNull();
    expect(await bridge("/docs/api-reference/")).toBeNull();
  });

  it("hands app pages to Void (SPA fallback)", async () => {
    expect(await bridge("/")).toBeNull();
    expect(await bridge("/app/endpoints")).toBeNull();
  });

  it("keeps the request body readable for Void after a fallthrough", async () => {
    const request = new Request("http://127.0.0.1:5188/not-an-api-path", {
      method: "POST",
      body: "hello",
    });
    const ctx = createExecutionContext();
    expect(await forwardToExistingApp(request, env, ctx)).toBeNull();
    expect(await request.text()).toBe("hello");
  });
});
