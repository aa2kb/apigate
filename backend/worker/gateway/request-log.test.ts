import { describe, expect, it } from "vitest";

import { MAX_PATH, requestDataPoint } from "./request-log";

describe("request log", () => {
  it("writes the documented column layout", () => {
    const point = requestDataPoint({
      teamId: "tm_a",
      integrationId: "in_b",
      gatewayId: "gw_g",
      method: "get",
      path: "/api/v2/me",
      status: 200,
      keyId: "gk_c",
      requestId: "r1",
      code: null,
      durationMs: 42,
      outcome: "completed",
      bytes: 1234,
      totalMs: 90,
    });
    expect(point).toEqual({
      indexes: ["in_b"],
      blobs: ["tm_a", "in_b", "GET", "200", "gk_c", "/api/v2/me", "r1", "", "completed", "gw_g"],
      doubles: [42, 200, 1234, 90],
    });
  });

  it("keeps gateway errors and trims long paths", () => {
    const point = requestDataPoint({
      teamId: "tm_a",
      integrationId: "in_b",
      method: "POST",
      path: `/${"x".repeat(900)}`,
      status: 401,
      keyId: null,
      requestId: "r2",
      code: "unauthorized",
      durationMs: 3,
      outcome: "failed",
      bytes: 0,
      totalMs: 3,
    });
    expect(point.blobs?.[4]).toBe("");
    expect(point.blobs?.[5]).toHaveLength(MAX_PATH);
    expect(point.blobs?.[7]).toBe("unauthorized");
  });
});
