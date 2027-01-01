import { describe, expect, it, vi } from "vitest";

import { requestLogs, toLogEntry } from "./analytics-logs";

describe("request logs", () => {
  it("maps rows to entries", () => {
    const e = toLogEntry({
      timestamp: "2026-12-05 10:20:00",
      integration_id: "in_a",
      method: "GET",
      path: "",
      status: 200,
      duration_ms: 12.6,
      key_id: "",
      request_id: "r1",
      code: "",
    });
    expect(e).toEqual({
      at: Date.parse("2026-12-05T10:20:00Z"),
      integrationId: "in_a",
      method: "GET",
      path: "/",
      status: 200,
      durationMs: 13,
      keyId: null,
      requestId: "r1",
      code: null,
      calls: 1,
    });
  });

  it("queries entries and volume with the same filters", async () => {
    const fetcher = vi.fn(async () => Response.json({ data: [] }));
    const logs = await requestLogs(
      { CF_ACCOUNT_ID: "a", CF_ANALYTICS_TOKEN: "t" },
      { teamId: "tm_0123456789abcdef" },
      "1h",
      { status: "5xx" },
      20,
      Date.now(),
      fetcher,
    );
    expect(logs.volume).toHaveLength(30);
    const bodies = fetcher.mock.calls.map((call) =>
      String((call as unknown as [string, RequestInit])[1].body),
    );
    expect(bodies.every((b) => b.includes("double2 >= 500 AND double2 < 600"))).toBe(true);
  });

  it("keeps the calls a sampled row stands for, so entries add up to the volume (#111)", async () => {
    // Synthetic: 6 rows, two of them sampled at 2, all in one bucket: 6 rows, 8 calls.
    const now = Date.parse("2026-12-05T10:30:00Z");
    const rows = Array.from({ length: 6 }, (_, i) => ({
      timestamp: "2026-12-05 10:20:00",
      integration_id: "in_a",
      method: "GET",
      path: `/orders/${i}`,
      status: 404,
      duration_ms: 5,
      key_id: "",
      request_id: `r${i}`,
      code: "",
      calls: i < 2 ? 2 : 1,
    }));
    const fetcher = vi.fn(async (_url: string, init: RequestInit) =>
      Response.json({
        data: String(init.body).includes("GROUP BY")
          ? [{ t: "2026-12-05 10:20:00", requests: 8, errors: 8, duration_sum: 40 }]
          : rows,
      }),
    );
    const logs = await requestLogs(
      { CF_ACCOUNT_ID: "a", CF_ANALYTICS_TOKEN: "t" },
      { teamId: "tm_0123456789abcdef" },
      "1h",
      { status: "4xx" },
      200,
      now,
      fetcher as unknown as typeof fetch,
    );
    expect(logs.entries).toHaveLength(6);
    expect(logs.volume.reduce((n, b) => n + b.requests, 0)).toBe(8);
    expect(logs.entries.reduce((n, e) => n + e.calls, 0)).toBe(8);
    expect(toLogEntry({ ...rows[0]!, calls: undefined }).calls).toBe(1);
  });
});
