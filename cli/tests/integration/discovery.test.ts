import { afterEach, expect, it, vi } from "vitest";

import type * as Analytics from "../../../backend/worker/services/analytics";
import { cliShapes } from "../../../backend/worker/test/cli-shapes";
import { request } from "../../../backend/worker/test/request";
import { teamEndpoint } from "../team-endpoint";
import type { TestCli } from "../test-cli";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

type Rows = { available: boolean; rows: unknown[] };

const analytics = vi.hoisted(() => ({ endpoint: "", unavailable: false }));

vi.mock("../../../backend/worker/services/analytics", async (importOriginal) => {
  const original = await importOriginal<typeof Analytics>();
  const row = {
    gateway: "",
    t: "2026-12-17 00:00:00",
    path: "/inbox/send",
    method: "POST",
    requests: 10,
    successes: 7,
    errors: 2,
    timed: 8,
    duration_sum: 640,
  };
  const runSql = async (env: Analytics.AnalyticsEnv, sql: string): Promise<Rows> => {
    const { endpoint, unavailable } = analytics;
    if (unavailable) throw new Error("Analytics unavailable");
    if (endpoint && sql.includes("AS successes")) {
      return { available: true, rows: [{ ...row, endpoint }] };
    }
    return original.runSql(env, sql);
  };
  return { ...original, runSql };
});

const METRICS = { requests: 10, successRate: 70, errorRate: 20, avgMs: 80 };

afterEach(() => {
  analytics.endpoint = "";
  analytics.unavailable = false;
});

/** Groups the one discovered route by hand, as the owner. */
async function groupRoute(ownerCli: TestCli, id: string): Promise<string[]> {
  const endpoint = ["--integration-id", id];
  const group = ["--name", "Messaging", "--prefix", "/messages"];
  const created = await ownerCli.run("discovery", "create", ...endpoint, ...group);
  expect(created.code).toBe(0);
  const pending = await ownerCli.run("discovery", "list", ...endpoint);
  const [route] = pending.read(cliShapes.pending).endpoints[0].ungrouped.apis;
  expect(route).toMatchObject(METRICS);
  const ids = ["--group-id", "/messages", "--route-ids", JSON.stringify([route.id])];
  const assign = ["discovery", "assign", ...endpoint, ...ids];
  const assigned = await ownerCli.run(...assign);
  expect(assigned.code).toBe(0);
  return assign;
}

it("assigns only ungrouped routes, and only for people who may edit", async () => {
  const { id, memberCli, ownerCli } = await teamEndpoint("cli-discovery");
  analytics.endpoint = id;
  const turnOff = ["discovery", "set", "--enabled=false"];
  const denied = await memberCli.run(...turnOff);
  expect(denied.code).toBe(3);
  const assign = await groupRoute(ownerCli, id);
  const deniedAssign = await memberCli.run(...assign);
  expect(deniedAssign.code).toBe(3);
  const repeated = await ownerCli.run(...assign);
  expect(repeated.code).not.toBe(0);
  const off = await ownerCli.run(...turnOff);
  expect(off.code).toBe(0);
});

it("reads the same metrics as the API, and the settings without analytics", async () => {
  const { id, memberCli, ownerCli, people } = await teamEndpoint("cli-metrics");
  analytics.endpoint = id;
  await groupRoute(ownerCli, id);
  await ownerCli.run("discovery", "set", "--enabled=false");
  const list = await memberCli.run("discovery", "list");
  const viaApi = await request(`/api/teams/${people.teamId}/discovery`, { as: people.member.as });
  expect(list.json()).toEqual(await viaApi.json());
  const group = { ...METRICS, apis: [{ source: "Manual" }] };
  expect(list.json()).toMatchObject({ enabled: false, endpoints: [{ groups: [group] }] });
  const { enabled, review, ...groups } = list.read(cliShapes.discovery);
  const settings = await memberCli.run("discovery", "settings");
  expect(settings.json()).toEqual({ enabled, review });
  const page = ["--integration-id", id, "--limit", "1"];
  const firstPage = await memberCli.run("discovery", "groups", ...page);
  expect(firstPage.json()).toEqual({ ...groups, nextCursor: null });
  analytics.unavailable = true;
  const unavailable = await memberCli.run("discovery", "groups");
  expect(unavailable.code).toBe(1);
  const stillSettings = await memberCli.run("discovery", "settings");
  expect(stillSettings.json()).toEqual({ enabled, review });
});
