import { afterEach, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";

import { cliShapes } from "../../../backend/worker/test/cli-shapes";
import { replyShapes } from "../../../backend/worker/test/reply-shapes";
import { request } from "../../../backend/worker/test/request";
import { teamWithRoles } from "../../../backend/worker/test/team";
import type { CliResult } from "../cli-result";
import { newToken } from "../new-token";
import { TestCli } from "../test-cli";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

const INVENTORY = JSON.stringify({
  name: "Test inventory",
  upstreamUrl: "https://inventory.example.test/v1",
  connectionId: null,
  transform: {
    request: {
      headers: [{ action: "set", name: "x-region", value: "west", source: "custom" }],
      body: [],
    },
    response: { headers: [], body: [] },
  },
});

/** Answers as the inventory API, and checks that the gateway sends its own header and no credentials. */
function fakeInventory(): MockInstance<typeof fetch> {
  return vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const { headers, url } = new Request(input, init);
    expect(url).toBe("https://inventory.example.test/v1/items/42");
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("x-gateway-key")).toBeNull();
    expect(headers.get("x-region")).toBe("west");
    return Promise.resolve(Response.json({ stock: 7 }));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

it("local inventory team", async () => {
  const { member, outsider, owner, teamId } = await teamWithRoles("inventory-team");
  const cli = new TestCli({ input: await newToken(owner.as) });
  const login = await cli.run("login", "--stdin");
  expect(login.code).toBe(0);
  const teams = await cli.run("teams", "list");
  expect(teams.read(replyShapes.teams)[0].id).toBe(teamId);
  const gateways = await cli.run("gateways", "list");
  expect(gateways.code).toBe(0);
  const integrations = await cli.run("integrations", "list");
  expect(integrations.json()).toEqual([]);
  const memberCli = new TestCli({ env: { APIGATE_TOKEN: await newToken(member.as) } });
  const denied = await memberCli.run("keys", "create", "--name", "Test denied");
  expect(denied.code).toBe(3);
  const hidden = await request(`/api/teams/${teamId}/keys`, { as: outsider.as });
  expect(hidden.status).toBe(404);
});

// scripts/demo.ts runs this test by its name and shows the three lines it prints.
it("local inventory demo", async () => {
  const { owner, teamId } = await teamWithRoles("inventory");
  const token = await newToken(owner.as);
  const cli = new TestCli({ input: token });
  await cli.run("login", "--stdin");
  const created = await cli.run("integrations", "create", "--json", INVENTORY);
  expect(created.code, created.err).toBe(0);
  const { id } = created.read(replyShapes.created);
  const reader = ["--name", "Test reader", "--integration-id", id];
  const createdKey = await cli.run("keys", "create", ...reader);
  const { key, record } = createdKey.read(cliShapes.key);
  expect(record.integrationId).toBe(id);
  const upstream = fakeInventory();
  const route = `/${teamId}/${id}/api/router/items/42`;
  const anonymous = await request(route);
  expect(anonymous.status).toBe(401);
  const wrongCredential = await request(route, { as: `Bearer ${token}` });
  expect(wrongCredential.status).toBe(401);
  const call = async (): Promise<CliResult> =>
    cli.run("call", id, "items/42", "--team", teamId, "--key", key);
  const allowed = await call();
  expect(allowed.code, allowed.err).toBe(0);
  expect(allowed.json()).toEqual({ stock: 7 });
  expect(upstream).toHaveBeenCalledTimes(1);
  console.log("GET /items/42    200 OK            upstream 1");
  const revoked = await cli.run("keys", "delete", record.id);
  expect(revoked.json()).toEqual({ ok: true });
  console.log("Access revoked   Test reader");
  const denied = await call();
  expect(denied.code).toBe(2);
  expect(denied.err).toContain("HTTP 401");
  expect(upstream).toHaveBeenCalledTimes(1);
  console.log("GET /items/42    401 Unauthorized  upstream 1");
});
