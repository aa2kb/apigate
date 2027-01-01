import { expect, it, vi } from "vitest";

import { cliShapes } from "../../../backend/worker/test/cli-shapes";
import { readReply } from "../../../backend/worker/test/read-reply";
import { replyShapes } from "../../../backend/worker/test/reply-shapes";
import { request } from "../../../backend/worker/test/request";
import { signIn } from "../../../backend/worker/test/sign-in";
import { teamWithRoles } from "../../../backend/worker/test/team";
import { newToken } from "../new-token";
import { TestCli } from "../test-cli";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

async function cliFor(authorization: string): Promise<TestCli> {
  return new TestCli({ env: { APIGATE_TOKEN: await newToken(authorization) } });
}

it("creates and revokes keys, and picks the only team automatically", async () => {
  const bo = await signIn("cli-bo@example.com", "Bo", "Kim");
  const onboarding = await request("/api/onboarding", { method: "POST", as: bo.as });
  const { createdTeam } = await readReply(onboarding, replyShapes.onboarding);
  const cli = await cliFor(bo.as);
  const created = await cli.run("keys", "create", "--name", "ci", "--team", createdTeam.id);
  const { key, record } = created.read(cliShapes.key);
  expect(key).toMatch(/^sgw_/);
  const list = await cli.run("keys", "list");
  expect(list.json()).toHaveLength(1);
  const removed = await cli.run("keys", "delete", record.id);
  expect(removed.json()).toEqual({ ok: true });
});

it("creates and revokes tokens; revoked tokens stop working at once", async () => {
  const bo = await signIn("cli-bo@example.com", "Bo", "Kim");
  await request("/api/onboarding", { method: "POST", as: bo.as });
  const cli = await cliFor(bo.as);
  const created = await cli.run("tokens", "create", "--name", "second");
  const { record, token } = created.read(cliShapes.token);
  expect(token).toMatch(/^apt_/);
  expect(record.name).toBe("second");
  const list = await cli.run("tokens", "list");
  expect(JSON.stringify(list.json())).not.toContain(token);
  const revoked = new TestCli({ env: { APIGATE_TOKEN: token } });
  const removed = await revoked.run("tokens", "delete", record.id);
  expect(removed.json()).toEqual({ ok: true });
  const after = await revoked.run("me", "show");
  expect(after.code).toBe(2);
  expect(after.err).toContain("Sign in required");
});

it("gives the same denial as the API for the same identity", async () => {
  const { member, outsider, owner, teamId } = await teamWithRoles("cli-roles");
  const keysPath = `/api/teams/${teamId}/keys`;
  const createKey = ["keys", "create", "--name", "x", "--team", teamId];
  const viaApi = await request(keysPath, { method: "POST", as: member.as, json: { name: "x" } });
  expect(viaApi.status).toBe(403);
  const { error } = await readReply(viaApi, replyShapes.failure);
  const memberCli = await cliFor(member.as);
  const denied = await memberCli.run(...createKey);
  expect(denied.code).toBe(3);
  expect(denied.err).toBe(`error: ${error.message} (${error.code})\n`);
  // an outsider cannot see the team at all, in the API or in the CLI
  const outsiderCli = await cliFor(outsider.as);
  const hidden = await outsiderCli.run("keys", "list", "--team", teamId);
  expect(hidden.code).toBe(1);
  const hiddenInApi = await request(keysPath, { as: outsider.as });
  expect(hiddenInApi.status).toBe(404);
  const ownerCli = await cliFor(owner.as);
  const allowed = await ownerCli.run(...createKey);
  expect(allowed.code).toBe(0);
});

it("calls the router with a gateway key", async () => {
  const { owner, teamId } = await teamWithRoles("cli-call");
  const cli = await cliFor(owner.as);
  const created = await cli.run("keys", "create", "--name", "r", "--team", teamId);
  const { key } = created.read(cliShapes.key);
  const call = ["call", "in_aaaaaaaaaaaaaaaa", "v1/me", "--team", teamId];
  const withKey = await cli.run(...call, "--key", key);
  expect(withKey.code).toBe(1); // no such endpoint: same as the router answers
  expect(withKey.err).toContain("HTTP 404");
  const withoutKey = await cli.run(...call);
  expect(withoutKey.code).toBe(2);
});
