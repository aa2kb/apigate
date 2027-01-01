import { expect, it, vi } from "vitest";

import { cliShapes } from "../../../backend/worker/test/cli-shapes";
import { teamWithRoles } from "../../../backend/worker/test/team";
import { newToken } from "../new-token";
import { savedSignIn } from "../saved-sign-in";
import { TestCli } from "../test-cli";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

const CY = { email: "ws-cy@example.com", firstName: "Cy", workspace: "acme" };
const BROKEN_FOLDER_FILES = [
  "profile: acme\n",
  "workspace: acme\ntoken: apt_x\n",
  "workspace:\n  - acme\n",
  "\tworkspace: acme",
];

it("stops before sending anything when the workspace is unknown or has no valid name", async () => {
  const cli = new TestCli();
  await savedSignIn(cli, CY);
  const sent = cli.requests;
  const unknown = await cli.run("teams", "list", "--workspace", "nope");
  expect(unknown.code).toBe(1);
  expect(unknown.err).toContain('No workspace "nope". Saved workspaces: acme.');
  const environment = new TestCli({ env: { APIGATE_WORKSPACE: "nope" } });
  const unknownInEnvironment = await environment.run("teams", "list");
  expect(unknownInEnvironment.err).toContain('No workspace "nope"');
  const unnamed = await cli.run("teams", "list", "--workspace");
  expect(unnamed.err).toContain("--workspace needs a name");
  const invalid = await cli.run("teams", "list", "--workspace", "../x");
  expect(invalid.err).toContain("not a valid workspace name");
  cli.folder = "workspace: nope\n";
  const unknownInFolder = await cli.run("teams", "list");
  expect(unknownInFolder.err).toContain('No workspace "nope"');
  expect(cli.requests).toBe(sent);
});

it.each(BROKEN_FOLDER_FILES)(
  "stops before sending anything for the folder file %j",
  async (text) => {
    const cli = new TestCli();
    await savedSignIn(cli, CY);
    const sent = cli.requests;
    cli.folder = text;
    const list = await cli.run("teams", "list");
    expect(list.code).toBe(1);
    expect(list.err).toContain(".apigate in this folder");
    expect(cli.requests).toBe(sent);
  },
);

it("stops before sending anything when a flag contradicts the named workspace", async () => {
  const cli = new TestCli();
  const { teams } = await savedSignIn(cli, CY);
  const { id } = teams[0];
  await cli.run("use", id, "--workspace", "acme");
  const sent = cli.requests;
  const show = ["teams", "show", "--workspace", "acme", "--team"];
  const otherTeam = await cli.run(...show, "tm_bbbbbbbbbbbbbbbb");
  expect(otherTeam.code).toBe(1);
  expect(otherTeam.err).toContain(`uses team ${id}`);
  const server = ["--url", "https://other.example"];
  const otherServer = await cli.run("teams", "list", "--workspace", "acme", ...server);
  expect(otherServer.err).toContain("is saved for");
  expect(cli.requests).toBe(sent);
  const sameTeam = await cli.run(...show, id);
  expect(sameTeam.code).toBe(0);
});

it("keeps each workspace's gateway key to itself", async () => {
  const { owner, teamId } = await teamWithRoles("ws-call");
  const token = await newToken(owner.as);
  const ownerCli = new TestCli({ env: { APIGATE_TOKEN: token } });
  const created = await ownerCli.run("keys", "create", "--name", "r", "--team", teamId);
  const { key } = created.read(cliShapes.key);
  const cli = new TestCli();
  const login = ["login", "--token", token, "--workspace"];
  const withGateway = await cli.run(...login, "gw", "--gateway-key", key);
  expect(withGateway.code).toBe(0);
  const plain = await cli.run(...login, "plain");
  expect(plain.code).toBe(0);
  expect(cli.saved("gw").gatewayKey).toBe(key);
  const call = ["call", "in_aaaaaaaaaaaaaaaa", "v1/me", "--team", teamId, "--workspace"];
  const withKey = await cli.run(...call, "gw");
  expect(withKey.err).toContain("HTTP 404"); // the key was accepted; there is no such endpoint
  const withoutKey = await cli.run(...call, "plain");
  expect(withoutKey.code).toBe(2);
  expect(withoutKey.err).toContain("No gateway key");
  const saved = await cli.run("login", "--workspace", "plain", "--gateway-key", key);
  expect(saved.out).toBe("Saved the gateway key.\n");
  expect(cli.saved("plain")).toMatchObject({ token, gatewayKey: key });
});
