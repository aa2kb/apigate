import { describe, expect, it, vi } from "vitest";
import { requestLogs, toLogEntry } from "./analytics-logs";

describe("request logs", () => {
  it("maps rows to entries", () => {
    const e = toLogEntry({ timestamp: "2026-12-05 10:20:00", integration_id: "in_a", method: "GET", path: "", status: 200, duration_ms: 12.6, key_id: "", request_id: "r1", code: "" });
    expect(e).toEqual({ at: Date.parse("2026-12-05T10:20:00Z"), integrationId: "in_a", method: "GET", path: "/", status: 200, durationMs: 13, keyId: null, requestId: "r1", code: null });
  });

  it("queries entries and volume with the same filters", async () => {
    const fetcher = vi.fn(async () => Response.json({ data: [] }));
    const logs = await requestLogs({ CF_ACCOUNT_ID: "a", CF_ANALYTICS_TOKEN: "t" }, { teamId: "tm_0123456789abcdef" }, "1h", { status: "5xx" }, 20, Date.now(), fetcher);
    expect(logs.volume).toHaveLength(30);
    const bodies = fetcher.mock.calls.map((call) => String((call as unknown as [string, RequestInit])[1].body));
    expect(bodies.every((b) => b.includes("double2 >= 500 AND double2 < 600"))).toBe(true);
  });
});
