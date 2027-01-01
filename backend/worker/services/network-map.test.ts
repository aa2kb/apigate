import { describe, expect, it } from "vitest";

import type { GatewayKey, Integration } from "../../db/schema";
import { flowsSql } from "./analytics-sql";
import { toNetworkMap } from "./network-map";

const key = (id: string, name: string, extra: Partial<GatewayKey> = {}) =>
  ({ id, name, lastUsedAt: null, revokedAt: null, ...extra }) as GatewayKey;
const endpoint = (id: string, name: string) => ({
  integration: {
    id,
    name,
    upstreamUrl: "https://api.example.com",
    connectionId: null,
  } as Integration,
  connection: null,
});
const row = (
  key_id: string,
  integration_id: string,
  requests: number,
  errors: number,
  duration_sum: number,
) => ({ t: "", key_id, integration_id, requests, errors, duration_sum });

describe("network map", () => {
  it("groups calls by gateway key and endpoint", () => {
    expect(flowsSql({ teamId: "tm_aaaaaaaaaaaaaaaa" }, "24h")).toContain(
      "GROUP BY key_id, integration_id",
    );
    expect(() => flowsSql({ teamId: "x' OR 1=1" }, "24h")).toThrow();
  });

  it("sums traffic per client and endpoint, busiest first, with a node for calls without a key", () => {
    const rows = [
      row("gk_a", "in_1", 90, 3, 900),
      row("gk_b", "in_1", 10, 0, 300),
      row("gk_a", "in_2", 20, 1, 200),
      row("", "in_2", 5, 5, 10),
    ];
    const keys = [
      key("gk_a", "Backend"),
      key("gk_b", "Cron"),
      key("gk_c", "Idle", { lastUsedAt: 5 }),
      key("gk_d", "Gone", { revokedAt: 1 }),
    ];
    const map = toNetworkMap(
      "24h",
      rows,
      keys,
      [endpoint("in_1", "Acme"), endpoint("in_2", "Zen")],
      "k3.apigate.dev",
    );

    expect(map.totals).toEqual({ requests: 125, errors: 9, avgMs: 11, successRate: 92.8 });
    expect(map.clients.map((c) => [c.name, c.requests])).toEqual([
      ["Backend", 110],
      ["Cron", 10],
      ["No valid key", 5],
      ["Idle", 0],
    ]);
    expect(map.clients[0]).toMatchObject({ id: "gk_a", errors: 4, avgMs: 10 });
    expect(map.clients[2]!.id).toBeNull();
    expect(map.endpoints.map((e) => [e.name, e.requests])).toEqual([
      ["Acme", 100],
      ["Zen", 25],
    ]);
    expect(map.flows[3]).toEqual({ keyId: null, integrationId: "in_2", requests: 5, errors: 5 });
  });

  it("keeps at most six clients but every endpoint", () => {
    const keys = Array.from({ length: 9 }, (_, i) => key(`gk_${i}`, `K${i}`));
    const integrations = Array.from({ length: 30 }, (_, i) => endpoint(`in_${i}`, `E${i}`));
    const map = toNetworkMap("1h", [], keys, integrations, "h");
    expect(map.clients).toHaveLength(6);
    expect(map.endpoints).toHaveLength(30);
  });
});
