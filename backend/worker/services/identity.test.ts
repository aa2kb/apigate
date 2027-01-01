import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";

import { DAY } from "../lib/time";
import { detail as userDetailSchema } from "../schemas-identity";
import type { Rule } from "../schemas-identity";
import { createKey } from "../test/endpoint";
import { createIdentityTeam, identityEnv } from "../test/identity-team";
import type { IdentityTeam } from "../test/identity-team";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { observeIdentity } from "./identity";
import { identityMaintenance } from "./identity-review";
import { listUsers } from "./user-profiles";
import { userDetail } from "./user-profiles/user-detail";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());
afterEach(() => vi.restoreAllMocks());

const headers = { "X-Subject": "P-100" };

type JoinedUser = IdentityTeam & { second: string; origin: MockInstance<typeof fetch> };

function answerOk(): MockInstance<typeof fetch> {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
}

/** Two endpoints with their own rules, before any user is recognised. */
async function createTwoEndpoints(name: string): Promise<JoinedUser> {
  const team = await createIdentityTeam(name);
  const { rule, saveRule, endpointId } = team;
  const second = await team.createEndpoint();
  const fields: Rule["fields"] = {
    id: { from: "body", path: "user.id" },
    firstName: { from: "body", path: "user.given" },
  };
  expect((await saveRule(endpointId, rule)).status).toBe(200);
  expect((await saveRule(second, { ...rule, fields })).status).toBe(200);
  return { ...team, second, origin: answerOk() };
}

/** One user who calls both endpoints, the second time with a busy provider. */
async function createJoinedUser(name: string): Promise<JoinedUser & { profileId: string }> {
  const team = await createTwoEndpoints(name);
  const { callEndpoint, endpointId, second, origin } = team;
  const first = await callEndpoint(endpointId, { headers, suffix: "?userEmail=test@example.com" });
  expect(first.status).toBe(200);
  origin.mockResolvedValueOnce(new Response("busy", { status: 503 }));
  const json = { user: { id: "P-100", given: "Synthetic" } };
  expect((await callEndpoint(second, { json })).status).toBe(503);
  const users = await team.listTeamUsers();
  expect(users).toHaveLength(1);
  return { ...team, profileId: users[0]?.profileId ?? "" };
}

describe("users across endpoints", () => {
  it("ignores calls without an ID, with an email as ID and with another key", async () => {
    const team = await createTwoEndpoints("unknown-users");
    const { ctx, teamId, endpointId, callEndpoint, listTeamUsers } = team;
    const other = await createKey(ctx);
    await callEndpoint(endpointId, { suffix: "?userEmail=none@example.com" });
    await callEndpoint(endpointId, { headers: { "X-Subject": "name@example.com" } });
    const router = `/${teamId}/${endpointId}/api/router/users`;
    await request(router, { as: `Bearer ${other.key}`, headers });
    expect(await listTeamUsers()).toHaveLength(0);
  });

  it("joins verified users and keeps field sources", async () => {
    const { base, as, profileId, listTeamUsers } = await createJoinedUser("profile");
    const [user] = await listTeamUsers();
    expect(user).toMatchObject({
      id: "P-100",
      email: "test@example.com",
      firstName: "Synthetic",
      lastName: "",
      displayName: "",
    });
    expect(user?.sources).toHaveLength(4);
    const response = await request(`${base}/users/${profileId}?errorsOnly=true`, { as });
    const detail = await readReply(response, userDetailSchema);
    expect(detail).toMatchObject({
      requests: 2,
      endpoints: 2,
      errorRate: 50,
      activity: [{ status: 503, route: "POST /users/{id}" }],
    });
    expect(detail.trend.reduce((sum, point) => sum + point.count, 0)).toBe(2);
  });
});

it("keeps gateways apart, saves a call once and applies retention and erasure", async () => {
  const team = await createJoinedUser("retention");
  const { base, as, teamId, endpointId, second, source, profileId, listTeamUsers } = team;
  const url = `${base}/users/${profileId}`;
  const gatewayId = "gw_1234567890123456";
  const time = Date.now();
  const usage = {
    endpointId,
    teamId,
    gatewayId,
    requestId: "synthetic",
    keyId: team.key.record.id,
    at: time - 2 * DAY,
    status: 200,
    ms: 42,
    path: "/private-string",
  };
  const incoming = { request: new Request("https://example.org", { headers }), buffer: null };
  for (let count = 0; count < 2; count++) {
    await observeIdentity({ db: source.db, env: identityEnv }, usage, incoming);
  }
  expect((await listUsers(source, { gatewayId, integrationId: second })).users).toHaveLength(0);
  expect((await listUsers(source, { gatewayId, q: "Synthetic" })).users).toHaveLength(1);
  expect((await userDetail(source, profileId, {})).requests).toBe(3);
  expect((await userDetail(source, profileId, { range: "24h" })).requests).toBe(2);
  const kept = await request(`${base}/users`, { as, method: "PATCH", json: { days: 1 } });
  expect(kept.status).toBe(200);
  expect((await userDetail(source, profileId, {})).requests).toBe(2);
  expect((await request(url, { as, method: "DELETE" })).status).toBe(200);
  expect((await request(url, { as })).status).toBe(404);
  expect(await listTeamUsers()).toHaveLength(0);
});

it("keeps services and namespaces apart until their data expires", async () => {
  const team = await createJoinedUser("namespaces");
  const { second, rule, saveRule, callEndpoint, listTeamUsers } = team;
  const service: Rule = { ...rule, kind: "service" };
  expect((await saveRule(second, service, 1)).status).toBe(200);
  await callEndpoint(second, { headers });
  const renamed = { ...rule, server: { ...rule.server, namespace: "different" } };
  expect((await saveRule(second, renamed, 2)).status).toBe(200);
  await callEndpoint(second, { headers });
  expect(await listTeamUsers()).toHaveLength(3);
  const url = `${team.base}/users/${team.profileId}`;
  expect((await request(url, { as: team.as, method: "DELETE" })).status).toBe(200);
  expect(await listTeamUsers()).toHaveLength(2);
  await identityMaintenance(identityEnv, Math.floor(Date.now() / DAY) * DAY + 9 * DAY);
  expect(await listTeamUsers()).toHaveLength(0);
});
