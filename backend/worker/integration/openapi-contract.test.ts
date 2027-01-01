import { describe, expect, it } from "vitest";

import { request } from "../test/request";

/**
 * The published API contract, as served through the Void bridge. A migration step must not change it by accident.
 * After an intended change: `pnpm exec vitest run --project worker openapi-contract -u` and review the diff.
 */
describe("public API contract", () => {
  it("serves the same OpenAPI document", async () => {
    const response = await request("/api/openapi.json");
    expect(response.status).toBe(200);
    await expect(`${JSON.stringify(await response.json(), null, 2)}\n`).toMatchFileSnapshot(
      "../../../docs/openapi/openapi.snapshot.json",
    );
  });
});
