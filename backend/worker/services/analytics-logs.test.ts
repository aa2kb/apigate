import { expect, it, vi } from "vitest";

import { getRequestLogs } from "./analytics-logs";

const ENV = { CF_ACCOUNT_ID: "a", CF_ANALYTICS_TOKEN: "t" };
const SCOPE = { teamId: "tm_0123456789abcdef" };

it("queries entries and volume with the same filters", async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ data: [] }));
  const logs = await getRequestLogs(ENV, SCOPE, {
    range: "1h",
    filter: { status: "5xx" },
    limit: 20,
    fetcher,
  });
  expect(logs.volume).toHaveLength(30);
  const queries = fetcher.mock.calls.map(([, init]) => init?.body);
  expect(queries).toHaveLength(2);
  for (const sql of queries) expect(sql).toContain("double2 >= 500 AND double2 < 600");
});

it("keeps the calls a sampled row stands for, so entries add up to the volume (#111)", async () => {
  // Synthetic: 6 rows, two of them sampled at 2, all in one bucket: 6 rows, 8 calls.
  const rows = Array.from({ length: 6 }, (_, index) => ({
    timestamp: "2026-12-05 10:20:00",
    integration_id: "in_a",
    method: "GET",
    path: `/orders/${index}`,
    status: 404,
    duration_ms: 5,
    key_id: "",
    request_id: `r${index}`,
    code: "",
    calls: index < 2 ? 2 : 1,
  }));
  const volume = [{ t: "2026-12-05 10:20:00", requests: 8, errors: 8, duration_sum: 40 }];
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ data: rows }))
    .mockResolvedValueOnce(Response.json({ data: volume }));
  const logs = await getRequestLogs(ENV, SCOPE, {
    range: "1h",
    filter: { status: "4xx" },
    now: Date.parse("2026-12-05T10:30:00Z"),
    fetcher,
  });
  expect(logs.entries).toHaveLength(6);
  expect(logs.volume.reduce((sum, bucket) => sum + bucket.requests, 0)).toBe(8);
  expect(logs.entries.reduce((sum, entry) => sum + entry.calls, 0)).toBe(8);
});
