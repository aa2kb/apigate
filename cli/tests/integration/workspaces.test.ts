import { expect, it, vi } from "vitest";

import { cliShapes } from "../../../backend/worker/test/cli-shapes";
import { TEST_ORIGIN } from "../../../backend/worker/test/request";
import { savedSignIn } from "../saved-sign-in";
import { TestCli } from "../test-cli";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

const ANA = { email: "ws-ana@example.com", firstName: "Ana", workspace: "acme" };
const BO = { email: "ws-bo@example.com", firstName: "Bo", workspace: "beta" };

async function signedInEmail(cli: TestCli, ...flags: string[]): Promise<unknown> {
  const profile = await cli.run("me", "show", ...flags);
  return profile.json();
}

it("runs each workspace as its own person, and the first saved one is the default", async () => {
  const cli = new TestCli();
  const ana = await savedSignIn(cli, ANA);
  const bo = await savedSignIn(cli, BO);
  expect(cli.saved("acme").token).toBe(ana.token);
  expect(cli.store.defaultWorkspace).toBe("acme");
  expect(Object.keys(cli.store.workspaces).toSorted()).toEqual(["acme", "beta"]);
  const acme = await cli.run("teams", "list", "--workspace", "acme");
  expect(acme.json()).toEqual(ana.teams);
  const beta = await cli.run("teams", "list", "--workspace", "beta");
  expect(beta.json()).toEqual(bo.teams);
  const standard = await cli.run("teams", "list");
  expect(standard.json()).toEqual(ana.teams);
});

it("chooses by flag, then environment, then the folder file, then the default", async () => {
  const cli = new TestCli();
  const ana = await savedSignIn(cli, ANA);
  await savedSignIn(cli, BO);
  cli.folder = "workspace: beta\n";
  expect(await signedInEmail(cli)).toHaveProperty("user.email", BO.email);
  const flag = await signedInEmail(cli, "--workspace", "acme");
  expect(flag).toHaveProperty("user.email", ANA.email);
  const environment = new TestCli({
    env: { APIGATE_WORKSPACE: "acme" },
    folder: "workspace: beta",
  });
  environment.store = cli.store;
  expect(await signedInEmail(environment)).toHaveProperty("user.email", ANA.email);
  const flagOverEnvironment = await signedInEmail(environment, "--workspace", "beta");
  expect(flagOverEnvironment).toHaveProperty("user.email", BO.email);
  // An explicit token still wins over any saved one.
  const token = await signedInEmail(cli, "--token", ana.token);
  expect(token).toHaveProperty("user.email", ANA.email);
});

it("keeps a default team for each workspace", async () => {
  const cli = new TestCli();
  const { teams } = await savedSignIn(cli, ANA);
  const bo = await savedSignIn(cli, BO);
  const used = await cli.run("use", teams[0].name, "--workspace", "acme");
  expect(used.code).toBe(0);
  expect(cli.saved("acme").team).toBe(teams[0].id);
  expect(cli.saved("beta").team).toBeUndefined();
  const shown = await cli.run("teams", "show", "--workspace", "acme");
  expect(shown.json()).toHaveProperty("id", teams[0].id);
  const current = await cli.run("workspaces", "current", "--workspace", "beta");
  expect(current.json()).toEqual({
    workspace: "beta",
    source: "flag",
    url: TEST_ORIGIN,
    team: null,
    token: `${bo.token.slice(0, 8)}…`,
    tokenSource: "workspace",
  });
});

it("lists workspaces without their secrets, and switches, signs out of and removes them", async () => {
  const cli = new TestCli();
  const ana = await savedSignIn(cli, ANA);
  const bo = await savedSignIn(cli, BO);
  const list = await cli.run("workspaces", "list");
  const names = list.read(cliShapes.workspaces).map(({ default: first, name }) => [name, first]);
  expect(names).toEqual([
    ["acme", true],
    ["beta", false],
  ]);
  expect(list.out).not.toContain(ana.token);
  expect(list.out).not.toContain(bo.token);
  const used = await cli.run("workspaces", "use", "beta");
  expect(used.out).toBe("Default workspace: beta\n");
  expect(await signedInEmail(cli)).toHaveProperty("user.email", BO.email);
  const logout = await cli.run("logout", "--workspace", "acme");
  expect(logout.code).toBe(0);
  expect(cli.saved("acme").token).toBeUndefined();
  expect(cli.saved("beta").token).toBe(bo.token);
  const signedOut = await cli.run("me", "show", "--workspace", "acme");
  expect(signedOut.code).toBe(2);
  const removed = await cli.run("workspaces", "remove", "beta");
  expect(removed.code).toBe(0);
  expect(cli.store.defaultWorkspace).toBeUndefined();
  expect(Object.keys(cli.store.workspaces)).toEqual(["acme"]);
});
