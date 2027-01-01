import { expect, it as bare, vi } from "vitest";
import { z } from "zod";

import {
  ApiStatsSchema,
  IntegrationAnalyticsSchema,
  NetworkMapSchema,
  RequestLogsSchema,
} from "../schemas-analytics";
import { addEndpoint, createKey, setupEndpoint } from "../test/endpoint";
import type { Endpoint } from "../test/endpoint";
import { fakeProvider } from "../test/fake-provider";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { uniqueEmail } from "../test/unique-email";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);
const sectionReply = z.record(z.string(), z.unknown());

async function analyticsEndpoint(): Promise<Endpoint & Awaited<ReturnType<typeof addEndpoint>>> {
  const base = await setupEndpoint(uniqueEmail("int"));
  return { ...base, ...(await addEndpoint(base, { connectionId: null })) };
}

it("returns empty analytics buckets when analytics aren't configured", async () => {
  const ctx = await analyticsEndpoint();
  const res = await request(`${ctx.ebase}/analytics?range=24h`, { as: ctx.owner.as });
  expect(res.status).toBe(200);
  const body = await readReply(res, IntegrationAnalyticsSchema);
  expect(body).toMatchObject({ range: "24h", available: false, totals: { requests: 0 } });
  expect(body.buckets).toHaveLength(24);
  expect((await request(`${ctx.ebase}/analytics?range=1y`, { as: ctx.owner.as })).status).toBe(400);
});

it("serves team analytics, API stats and logs (empty without analytics credentials)", async () => {
  const ctx = await analyticsEndpoint();
  const team = `/api/teams/${ctx.team.id}`;
  const overview = await request(`${team}/analytics?range=7d`, { as: ctx.owner.as });
  expect(await overview.json()).toMatchObject({ range: "7d", available: false, integrations: [] });
  const apis = await readReply(
    await request(`${team}/apis?range=24h&integrationId=${ctx.integration.id}`, {
      as: ctx.owner.as,
    }),
    ApiStatsSchema,
  );
  expect(apis).toMatchObject({ range: "24h", available: false, apis: [] });
  expect(apis.starts).toHaveLength(24);
  const logs = await readReply(
    await request(`${team}/logs?status=5xx&method=GET&q=/cases`, { as: ctx.owner.as }),
    RequestLogsSchema,
  );
  expect(logs).toMatchObject({ range: "1h", available: false, entries: [] });
  expect(logs.volume).toHaveLength(30);
  for (const section of ["totals", "buckets", "gateways", "integrations", "volume", "entries"]) {
    const resource = ["volume", "entries"].includes(section) ? "logs" : "analytics";
    const answer = await readReply(
      await request(`${team}/${resource}?section=${section}`, { as: ctx.owner.as }),
      sectionReply,
    );
    expect(Object.keys(answer).toSorted()).toEqual(
      ["range", "available", section, ...(section === "gateways" ? ["buckets"] : [])].toSorted(),
    );
  }
  expect((await request(`${team}/analytics?section=other`, { as: ctx.owner.as })).status).toBe(400);
  expect(
    (await request(`${team}/logs?q=${encodeURIComponent("x' OR 1=1")}`, { as: ctx.owner.as }))
      .status,
  ).toBe(400);
  expect((await request(`${team}/logs?status=600`, { as: ctx.owner.as })).status).toBe(400);
});

it("serves the network map: keys, gateway host and endpoints (no traffic without analytics credentials)", async () => {
  const ctx = await analyticsEndpoint();
  const { record } = await createKey(ctx);
  const path = `/api/teams/${ctx.team.id}/network`;
  const response = await request(`${path}?range=24h`, { as: ctx.owner.as });
  const raw: unknown = await response.json();
  const map = NetworkMapSchema.parse(raw);
  expect(map).toMatchObject({
    range: "24h",
    available: false,
    flows: [],
    totals: { requests: 0, successRate: 100 },
  });
  expect(map.host).toMatch(/\.localhost$/);
  expect(raw).toHaveProperty("clients", [
    { id: record.id, name: record.name, lastUsedAt: null, requests: 0, errors: 0, avgMs: 0 },
  ]);
  expect(raw).toHaveProperty("endpoints", [
    {
      id: ctx.integration.id,
      name: ctx.integration.name,
      status: "connected",
      requests: 0,
      errors: 0,
      avgMs: 0,
    },
  ]);
  expect((await request(`/api/teams/${ctx.team.id}/network`)).status).toBe(401);
});
