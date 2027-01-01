import { describe, expect, it, vi } from "vitest";

import {
  bucketStarts,
  teamAnalytics,
  toAnalytics,
  toTeamAnalytics,
  trafficAnalytics,
} from "./analytics";

const TEAM = "tm_0123456789abcdef";
const ID = "in_0123456789abcdef";
const NOW = Date.parse("2026-12-05T10:30:00Z");
const row = (t: string, requests: number, errors: number, duration: number) => ({
  t,
  requests: String(requests),
  errors: String(errors),
  duration_sum: duration,
});

describe("analytics", () => {
  it("covers the whole range with buckets", () => {
    const hours = bucketStarts("24h", NOW);
    expect(hours).toHaveLength(24);
    expect(hours.at(-1)).toBe(Date.parse("2026-12-05T10:00:00Z"));
    expect(bucketStarts("1h", NOW)).toHaveLength(30);
    expect(bucketStarts("7d", NOW)).toHaveLength(28);
    expect(bucketStarts("30d", NOW)).toHaveLength(30);
  });

  it("fills empty buckets and adds totals", () => {
    const a = toAnalytics("24h", [row("2026-12-05 09:00:00", 10, 1, 1500)], NOW);
    expect(a.buckets.filter((b) => b.requests)).toEqual([
      { start: Date.parse("2026-12-05T09:00:00Z"), requests: 10, errors: 1, avgMs: 150 },
    ]);
    expect(a.totals).toEqual({ requests: 10, errors: 1, avgMs: 150, successRate: 90 });
    expect(toAnalytics("24h", [], NOW).totals).toEqual({
      requests: 0,
      errors: 0,
      avgMs: 0,
      successRate: 100,
    });
  });

  it("sums integrations into the team series and keeps one series each, busiest first", () => {
    const rows = [
      { ...row("2026-12-05 09:00:00", 2, 0, 200), integration_id: "in_a" },
      { ...row("2026-12-05 09:00:00", 5, 1, 500), integration_id: "in_b" },
      { ...row("2026-12-05 10:00:00", 1, 0, 100), integration_id: "in_a" },
    ];
    const a = toTeamAnalytics("24h", rows, NOW);
    expect(a.totals.requests).toBe(8);
    expect(a.integrations.map((i) => [i.integrationId, i.total])).toEqual([
      ["in_b", 5],
      ["in_a", 3],
    ]);
    expect(a.integrations[1]!.requests.slice(-2)).toEqual([2, 1]);
  });

  it("returns empty data without credentials and queries the SQL API with them", async () => {
    expect(
      (await trafficAnalytics({}, { teamId: TEAM, integrationId: ID }, "24h", NOW)).available,
    ).toBe(false);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [] }));
    const a = await teamAnalytics(
      { CF_ACCOUNT_ID: "acc", CF_ANALYTICS_TOKEN: "tok" },
      TEAM,
      "7d",
      NOW,
      fetcher,
    );
    expect(a.available).toBe(true);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/analytics_engine/sql");
    expect(init?.headers).toHaveProperty("Authorization", "Bearer tok");
    expect(init?.body).toContain(`blob1 = '${TEAM}'`);
  });
});

it("attributes history to the default only and counts a shared endpoint once per call", async () => {
  const original = "gw_0123456789abcdef";
  const partner = "gw_abcdef0123456789";
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () =>
    Response.json({
      data: ["", original, partner].map((gateway_id, i) => ({
        ...row("2026-12-05 10:00:00", i + 1, 0, 0),
        integration_id: ID,
        gateway_id,
      })),
    }),
  );
  const read = (id?: string) =>
    teamAnalytics(
      { CF_ACCOUNT_ID: "test", CF_ANALYTICS_TOKEN: "test" },
      TEAM,
      "24h",
      NOW,
      fetcher,
      id,
    );
  const totals = await read();
  expect(totals.gateways.map((g) => [g.gatewayId, g.total])).toEqual([
    [original, 3],
    [partner, 3],
  ]);
  expect(totals.totals.requests).toBe(6);
  expect(totals.integrations[0]?.total).toBe(6);
  await read(original);
  await read(partner);
  expect(fetcher.mock.calls[1]?.[1]?.body).toContain(`(blob10 = '${original}' OR blob10 = '')`);
  expect(fetcher.mock.calls[2]?.[1]?.body).toContain(`blob10 = '${partner}'`);
  expect(fetcher.mock.calls[2]?.[1]?.body).not.toContain("OR blob10");
});
