import { env } from "cloudflare:workers";
import { expect, it, vi } from "vitest";

import { createDb } from "../../db/client";
import { addEndpoint, setupEndpoint } from "../test/endpoint";
import { request } from "../test/request";
import { initialDecisions } from "./discovery/initial-decisions";
import { loadDecisions } from "./discovery/load-decisions";
import { saveDecisions } from "./discovery/save-decisions";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

it("validates ownership, persists team settings, rejects stale revisions and duplicate groups", async () => {
  const ctx = await setupEndpoint("discovery@example.com");
  const { integration } = await addEndpoint(ctx, { connectionId: null });
  const url = `/api/teams/${ctx.team.id}/discovery`;
  const { as } = ctx.owner;
  const createGroup = async (integrationId: string): Promise<number> => {
    const json = { integrationId, name: "Billing", prefix: "/billing" };
    const response = await request(`${url}/groups`, { as, method: "POST", json });
    return response.status;
  };
  expect(await createGroup(integration.id)).toBe(200);
  expect(await createGroup(integration.id)).toBe(409);
  expect(await createGroup("in_1234567890123456")).toBe(404);
  const otherGateway = await request(`${url}?gatewayId=gw_1234567890123456`, { as });
  expect(otherGateway.status).toBe(404);
  const db = createDb(env);
  const stale = await loadDecisions(db, ctx.team.id);
  const paused = await request(url, { as, method: "PATCH", json: { enabled: false } });
  expect(paused.status).toBe(200);
  await expect(saveDecisions(db, stale)).rejects.toThrow("Refresh");
  const report = await request(url, { as });
  expect(await report.json()).toMatchObject({
    enabled: false,
    endpoints: [{ groups: [{ name: "Billing", requests: 0 }] }],
  });
});

it("reads the switch without analytics", async () => {
  const { owner, team } = await setupEndpoint("sections@example.com");
  const settings = await request(`/api/teams/${team.id}/discovery/settings`, { as: owner.as });
  expect(settings.headers.get("Server-Timing")).toContain("total");
  expect(await settings.json()).toEqual({ enabled: true, review: initialDecisions().review });
});

it("pages the endpoint list independently", async () => {
  const ctx = await setupEndpoint("discovery-pages@example.com");
  const readPage = async (query: string): Promise<Response> =>
    request(`/api/teams/${ctx.team.id}/discovery/groups?${query}`, { as: ctx.owner.as });
  const readJson = async (query: string): Promise<unknown> => (await readPage(query)).json();
  const added = [
    await addEndpoint(ctx, { connectionId: null, name: "First" }),
    await addEndpoint(ctx, { connectionId: null, name: "Second" }),
  ];
  const [first, second] = added.map(({ integration }) => integration.id).toSorted();
  expect(await readJson("limit=1")).toMatchObject({
    endpoints: [{ id: first }],
    nextCursor: first,
  });
  expect(await readJson(`limit=1&cursor=${first}`)).toMatchObject({
    endpoints: [{ id: second }],
    nextCursor: null,
  });
  expect(await readJson(`cursor=${second}`)).toMatchObject({ endpoints: [], nextCursor: null });
  const refused = { "limit=0": 400, "limit=101": 400, "cursor=invalid": 400 };
  for (const [query, status] of Object.entries(refused)) {
    expect((await readPage(query)).status).toBe(status);
  }
  expect((await readPage("integrationId=in_0000000000000000")).status).toBe(404);
});
