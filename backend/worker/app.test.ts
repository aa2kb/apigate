import { describe, expect, it } from "vitest";

import { request } from "./test/request";

describe("API app", () => {
  it("returns JSON 404 for unknown routes", async () => {
    const res = await request("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Route not found" } });
  });
});
