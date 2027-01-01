import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createDb } from "../../db/client";
import { defaultGatewayId } from "../lib/ids";
import { addEndpoint, setupEndpoint } from "../test/endpoint";
import { readReviewBatch } from "../test/read-review-batch";
import { request } from "../test/request";
import { change, load, save } from "./discovery";
import { hierarchy, initial, discoverySql } from "./discovery-model";
import type { Row } from "./discovery-model";
import { reviewTeam, sanitize } from "./discovery-review";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());
afterEach(() => vi.restoreAllMocks());
const team = "tm_1234567890123456";
const endpoints = [
  { id: "a", name: "Accounts" },
  { id: "b", name: "Cases" },
];
const row = (path: string, extra: Partial<Row> = {}): Row => ({
  path,
  method: "GET",
  endpoint: "a",
  gateway: "",
  t: "2026-12-17 01:00:00",
  requests: 10,
  successes: 8,
  errors: 1,
  timed: 8,
  duration_sum: 800,
  ...extra,
});
const rows = [
  row("/users/12"),
  row("/users/82", {
    gateway: "partners",
    requests: 90,
    successes: 90,
    errors: 0,
    timed: 72,
    duration_sum: 720,
  }),
  row("/users/12", { method: "POST" }),
  row("/users/12", { endpoint: "b" }),
  row("/internal/action"),
  row("/inbox/send"),
];

describe("endpoint discovery", () => {
  it.each([true, false])(
    "uses a Double fallback for Analytics Engine durations (history=%s)",
    (history) => {
      expect(discoverySql({ teamId: team }, history)).toContain(
        "IF(double1 >= 0, _sample_interval * double1, 0.0)",
      );
    },
  );

  it("normalizes separately, preserves redirects in denominators and weights timed samples", async () => {
    const state = initial();
    const [a, b] = await hierarchy(team, endpoints, rows, [], state);
    expect(a!.groups[0]).toMatchObject({
      name: "Users",
      prefix: "/users",
      requests: 110,
      successRate: 96.36,
      errorRate: 1.82,
      avgMs: 26,
    });
    expect(a!.groups[0]!.apis[0]).toMatchObject({
      path: "/users/{id}",
      method: "GET",
      requests: 100,
      successRate: 98,
      errorRate: 1,
      avgMs: 19,
    });
    expect(a!.ungrouped).toMatchObject({
      requests: 20,
      successRate: 80,
      errorRate: 10,
      avgMs: 100,
    });
    expect(b!.groups[0]).toMatchObject({ name: "Users", requests: 10 });
    const [filtered] = await hierarchy(team, endpoints, rows, [], state, defaultGatewayId(team));
    expect(filtered!.groups[0]!.requests).toBe(20);
    expect(discoverySql({ teamId: team }, false)).toContain("double2 >= 200 AND double2 < 300");
  });
  it("does not steal routes, honors prefix boundaries, rejects cross-endpoint IDs and freezes choices", async () => {
    const state = initial();
    const read = () => hierarchy(team, endpoints, rows, [], state);
    change(state, await read(), {
      integrationId: "a",
      name: "Inbox",
      prefix: "/inbox/",
      includeExisting: true,
    });
    change(state, await read(), {
      integrationId: "a",
      name: "Empty",
      prefix: "/inter",
      includeExisting: true,
    });
    const tree = await read();
    expect(tree[0]!.groups.find((g) => g.name === "Empty")).toMatchObject({
      requests: 0,
      avgMs: null,
      successRate: null,
      errorRate: null,
    });
    expect(tree[0]!.groups.find((g) => g.name === "Inbox")?.apis[0]!.source).toBe("Manual");
    const routeIds = [tree[0]!.ungrouped.apis[0]!.id];
    expect(() =>
      change(state, tree, { integrationId: "b", groupId: "/users", routeIds }),
    ).toThrow();
    change(state, tree, { integrationId: "a", groupId: "/users", routeIds });
    for (const enabled of [false, true]) {
      change(state, await read(), { enabled });
      expect((await read())[0]!.groups.find((g) => g.name === "Users")?.requests).toBe(120);
    }
  });
  it("validates ownership, persists team settings, rejects stale revisions and duplicate groups", async () => {
    const ctx = await setupEndpoint("discovery@example.com");
    const { integration } = await addEndpoint(ctx, { connectionId: null });
    const url = `/api/teams/${ctx.team.id}/discovery`;
    const as = ctx.owner.as;
    const create = (integrationId: string) =>
      request(`${url}/groups`, {
        as,
        method: "POST",
        json: { integrationId, name: "Billing", prefix: "/billing" },
      });
    expect((await create(integration.id)).status).toBe(200);
    expect((await create(integration.id)).status).toBe(409);
    expect((await create("in_1234567890123456")).status).toBe(404);
    expect((await request(`${url}?gatewayId=gw_1234567890123456`, { as })).status).toBe(404);
    const db = createDb(env);
    const stale = await load(db, ctx.team.id);
    expect((await request(url, { as, method: "PATCH", json: { enabled: false } })).status).toBe(
      200,
    );
    await expect(save(db, stale)).rejects.toThrow("Refresh");
    expect(await (await request(url, { as })).json()).toMatchObject({
      enabled: false,
      endpoints: [{ groups: [{ name: "Billing", requests: 0 }] }],
    });
  });
  it("reads the switch without analytics and pages the endpoint list independently", async () => {
    const ctx = await setupEndpoint("sections@example.com");
    const as = ctx.owner.as;
    const url = `/api/teams/${ctx.team.id}/discovery`;
    const ids = [];
    for (const name of ["First", "Second"]) {
      ids.push((await addEndpoint(ctx, { connectionId: null, name })).integration.id);
    }
    ids.sort();
    const settings = await request(`${url}/settings`, { as });
    expect(settings.headers.get("Server-Timing")).toContain("total");
    expect(await settings.json()).toEqual({ enabled: true, review: initial().review });
    const read = async (query: string) => (await request(`${url}/groups?${query}`, { as })).json();
    expect(await read("limit=1")).toMatchObject({
      endpoints: [{ id: ids[0] }],
      nextCursor: ids[0],
    });
    expect(await read(`limit=1&cursor=${ids[0]}`)).toMatchObject({
      endpoints: [{ id: ids[1] }],
      nextCursor: null,
    });
    expect(await read(`cursor=${ids[1]}`)).toMatchObject({ endpoints: [], nextCursor: null });
    for (const query of ["limit=0", "limit=101", "cursor=invalid"]) {
      expect((await request(`${url}/groups?${query}`, { as })).status).toBe(400);
    }
    expect((await request(`${url}/groups?integrationId=in_0000000000000000`, { as })).status).toBe(
      404,
    );
  });

  it("claims once, caps, redacts, defers excess, preserves manual edits and skips unchanged work", async () => {
    const ctx = await setupEndpoint("review@example.com");
    const { integration } = await addEndpoint(ctx, { connectionId: null });
    const endpoint = integration.id;
    const db = createDb(env);
    const sample = [
      row("/messages", { endpoint }),
      ...Array.from({ length: 14 }, (_, i) =>
        row(`/inbox/send/private${String.fromCharCode(97 + i)}`, { endpoint }),
      ),
    ];
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ data: sample }));
    const calls: string[] = [];
    const model: typeof fetch = async (_, init) => {
      const { payload, items } = readReviewBatch(init?.body);
      calls.push(payload);
      const matches = items.map(() => "/messages");
      return Response.json({ choices: [{ message: { content: JSON.stringify({ matches }) } }] });
    };
    const local = {
      ...env,
      CF_ACCOUNT_ID: "test",
      CF_ANALYTICS_TOKEN: "test",
      OPENAI_API_KEY: "test",
    };
    const run = (day: number) => reviewTeam(db, local, ctx.team.id, day * 86_400_000, model);
    const current = async () => (await load(db, ctx.team.id)).state;
    await run(1);
    await run(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]).not.toMatch(/private|in_|tm_/);
    expect(sanitize("/inbox/a%40b?token=q")).toBe("/inbox/{value}");
    expect((await current()).review).toMatchObject({ assigned: 12, status: "Capped" });
    const snap = await load(db, ctx.team.id);
    const targets = [{ id: endpoint, name: "Test" }];
    const tree = await hierarchy(ctx.team.id, targets, sample, [], snap.state);
    const id = tree[0]!.ungrouped.apis[0]!.id;
    change(snap.state, tree, { integrationId: endpoint, groupId: "/messages", routeIds: [id] });
    await save(db, snap);
    await reviewTeam(
      db,
      local,
      ctx.team.id,
      2 * 86_400_000,
      async () => new Response(null, { status: 429 }),
    );
    expect((await current()).review.status).toBe("Failed");
    await run(3);
    expect((await current()).review.assigned).toBe(1);
    await run(4);
    expect((await current()).review.status).toBe("Skipped");
    expect((await current()).endpoints[endpoint]!.choices[id]!.source).toBe("Manual");
    expect(calls).toHaveLength(2);
  });
});
