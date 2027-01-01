import { afterEach, expect, it, vi } from "vitest";

import { Gateway } from "../../../schemas-gateways";
import { createIdentityTeam } from "../../../test/identity-team";
import type { IdentityTeam } from "../../../test/identity-team";
import { readReply } from "../../../test/read-reply";
import { request } from "../../../test/request";

vi.mock("../../../email/send", async () =>
  (await import("../../../test/fake-email")).fakeEmailModule(),
);
afterEach(() => vi.restoreAllMocks());

const headers = { "X-Subject": "123" };

/** Adds a second gateway that serves the team's endpoint and accepts its key. Returns its host. */
async function addGateway({ base, as, endpointId, key }: IdentityTeam): Promise<string> {
  const path = `${base}/gateways`;
  const added = await request(path, { method: "POST", as, json: { name: "Test Partner" } });
  const { id, host } = await readReply(added, Gateway.loose());
  const json = { endpointIds: [endpointId], keyIds: [key.record.id] };
  const assigned = await request(`${path}/${id}`, { method: "PATCH", as, json });
  expect(assigned.status).toBe(200);
  return host;
}

it("isolates identical IDs in two teams and attributes calls on two real gateway hosts", async () => {
  const north = await createIdentityTeam("north-team");
  const south = await createIdentityTeam("south-team");
  expect((await north.saveRule(north.endpointId, south.rule)).status).toBe(400);
  expect((await south.saveRule(north.endpointId, south.rule)).status).toBe(404);
  expect((await north.saveRule(north.endpointId, north.rule)).status).toBe(200);
  expect((await south.saveRule(south.endpointId, south.rule)).status).toBe(200);
  const host = await addGateway(north);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  await north.callEndpoint(north.endpointId, { headers });
  await south.callEndpoint(south.endpointId, { headers });
  const as = `Bearer ${north.key.key}`;
  const reply = await request(`/${north.endpointId}/api/router/me`, { host, headers, as });
  expect(reply.status).toBe(200);
  const [alice] = await north.listTeamUsers();
  const [bob] = await south.listTeamUsers();
  expect(alice?.scopes).toHaveLength(2);
  expect(bob?.scopes).toHaveLength(1);
  expect(alice?.profileId).not.toEqual(bob?.profileId);
  const foreign = `${north.base}/users/${bob?.profileId}`;
  expect((await request(foreign, { as: north.as, method: "DELETE" })).status).toBe(404);
  expect(await south.listTeamUsers()).toHaveLength(1);
});

it("recognises nobody new when request logs are off", async () => {
  const team = await createIdentityTeam("logs-off");
  const { base, as, endpointId } = team;
  expect((await team.saveRule(endpointId, team.rule)).status).toBe(200);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  await team.callEndpoint(endpointId, { headers });
  const url = `${base}/integrations/${endpointId}`;
  const changed = await request(url, { as, method: "PATCH", json: { logRequests: false } });
  expect(changed.status).toBe(200);
  const reply = await team.callEndpoint(endpointId, { headers: { "X-Subject": "other" } });
  expect(reply.status).toBe(200);
  expect(await team.listTeamUsers()).toHaveLength(1);
});
