import { expect, it } from "vitest";

import { toNetworkMap } from "./to-network-map";

type MapParts = Parameters<typeof toNetworkMap>[2];

const key = (id: string, name: string): MapParts["keys"][number] => ({
  id,
  name,
  lastUsedAt: null,
  revokedAt: null,
});
const endpoint = (id: string, name: string): MapParts["integrations"][number] => ({
  integration: { id, name, upstreamUrl: "https://api.example.com", connectionId: null },
  connection: null,
});

it("sums traffic per client and endpoint, busiest first, with a node for calls without a key", () => {
  const rows = [
    { key_id: "gk_a", integration_id: "in_1", requests: 90, errors: 3, duration_sum: 900 },
    { key_id: "gk_b", integration_id: "in_1", requests: 10, errors: 0, duration_sum: 300 },
    { key_id: "gk_a", integration_id: "in_2", requests: 20, errors: 1, duration_sum: 200 },
    { key_id: "", integration_id: "in_2", requests: 5, errors: 5, duration_sum: 10 },
  ];
  const keys = [
    key("gk_a", "Backend"),
    key("gk_b", "Cron"),
    { ...key("gk_c", "Idle"), lastUsedAt: 5 },
    { ...key("gk_d", "Gone"), revokedAt: 1 },
  ];
  const integrations = [endpoint("in_1", "Acme"), endpoint("in_2", "Zen")];
  const result = { available: true, rows };
  const map = toNetworkMap("24h", result, { keys, integrations, host: "k3.apigate.dev" });

  expect(map.totals).toEqual({ requests: 125, errors: 9, avgMs: 11, successRate: 92.8 });
  expect(map.clients.map(({ name, requests }) => [name, requests])).toEqual([
    ["Backend", 110],
    ["Cron", 10],
    ["No valid key", 5],
    ["Idle", 0],
  ]);
  expect(map.clients[0]).toMatchObject({ id: "gk_a", errors: 4, avgMs: 10 });
  expect(map.clients[2]?.id).toBeNull();
  expect(map.endpoints.map(({ name, requests }) => [name, requests])).toEqual([
    ["Acme", 100],
    ["Zen", 25],
  ]);
  expect(map.flows[3]).toEqual({ keyId: null, integrationId: "in_2", requests: 5, errors: 5 });
});

it("keeps at most six clients but every endpoint", () => {
  const keys = Array.from({ length: 9 }, (_, index) => key(`gk_${index}`, `K${index}`));
  const integrations = Array.from({ length: 30 }, (_, index) =>
    endpoint(`in_${index}`, `E${index}`),
  );
  const map = toNetworkMap("1h", { available: true, rows: [] }, { keys, integrations, host: "h" });
  expect(map.clients).toHaveLength(6);
  expect(map.endpoints).toHaveLength(30);
});
