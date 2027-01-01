import { expect, it, vi } from "vitest";

import { getTeamTraffic } from "./get-team-traffic";
import { getTraffic } from "./get-traffic";

const TEAM = "tm_0123456789abcdef";
const ID = "in_0123456789abcdef";
const NOW = Date.parse("2026-12-05T10:30:00Z");
const ENV = { CF_ACCOUNT_ID: "acc", CF_ANALYTICS_TOKEN: "tok" };

it("returns empty data without credentials", async () => {
  const scope = { teamId: TEAM, integrationId: ID };
  const { available } = await getTraffic({}, scope, { range: "24h", now: NOW });
  expect(available).toBe(false);
});

it("queries the SQL API with the credentials", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [] }));
  const traffic = await getTeamTraffic(ENV, { teamId: TEAM }, { range: "7d", now: NOW, fetcher });
  expect(traffic.available).toBe(true);
  const [url, init] = fetcher.mock.calls[0] ?? [];
  expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/analytics_engine/sql");
  expect(init?.headers).toHaveProperty("Authorization", "Bearer tok");
  expect(init?.body).toContain(`blob1 = '${TEAM}'`);
});

it("refuses rows that are not what the query asked for", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [{ t: 1 }] }));
  const traffic = getTeamTraffic(ENV, { teamId: TEAM }, { range: "7d", now: NOW, fetcher });
  await expect(traffic).rejects.toThrow("integration_id");
});

it("attributes history to the default only and counts a shared endpoint once per call", async () => {
  const original = "gw_0123456789abcdef";
  const partner = "gw_abcdef0123456789";
  const data = ["", original, partner].map((gateway_id, index) => ({
    t: "2026-12-05 10:00:00",
    requests: String(index + 1),
    errors: "0",
    duration_sum: 0,
    integration_id: ID,
    gateway_id,
  }));
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ data }));
  const options = { range: "24h", now: NOW, fetcher } as const;

  const all = await getTeamTraffic(ENV, { teamId: TEAM }, options);
  expect(all.gateways.map(({ gatewayId, total }) => [gatewayId, total])).toEqual([
    [original, 3],
    [partner, 3],
  ]);
  expect(all.totals.requests).toBe(6);
  expect(all.integrations[0]?.total).toBe(6);

  await getTeamTraffic(ENV, { teamId: TEAM, gatewayId: original }, options);
  await getTeamTraffic(ENV, { teamId: TEAM, gatewayId: partner }, options);
  const queries = fetcher.mock.calls.map(([, init]) => init?.body);
  expect(queries[1]).toContain(`(blob10 = '${original}' OR blob10 = '')`);
  expect(queries[2]).toContain(`blob10 = '${partner}'`);
  expect(queries[2]).not.toContain("OR blob10");
});
