import { expect, it, vi } from "vitest";

import { readTeams } from "../../../backend/worker/test/read-teams";
import { request, TEST_ORIGIN } from "../../../backend/worker/test/request";
import { signIn } from "../../../backend/worker/test/sign-in";
import { newToken } from "../new-token";
import { TestCli } from "../test-cli";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

const OTHER_SERVER = ["--url", "https://other.example"];

it("signs in with a token, then shows the same data as the API", async () => {
  const ana = await signIn("cli-ana@example.com", "Ana", "Lopez");
  await request("/api/onboarding", { method: "POST", as: ana.as });
  const token = await newToken(ana.as);
  const cli = new TestCli();
  const signedOut = await cli.run("me", "show");
  expect(signedOut.code).toBe(2);
  const login = await cli.run("login", "--token", token);
  expect(login.out).toBe("Signed in as cli-ana@example.com\n");
  expect(cli.config).toMatchObject({ token, url: TEST_ORIGIN });
  const teams = await cli.run("teams", "list");
  expect(teams.json()).toEqual(await readTeams(ana.as));
  const profile = await cli.run("me", "show");
  expect(profile.json()).toHaveProperty("user.email", "cli-ana@example.com");
  const table = await cli.run("teams", "list", "--output", "table");
  expect(table.out).toContain("name");
  const logout = await cli.run("logout");
  expect(logout.out).toBe("Signed out.\n");
  expect(cli.config.token).toBeUndefined();
});

it("never sends a saved sign-in to another server", async () => {
  const ana = await signIn("cli-ana@example.com", "Ana", "Lopez");
  await request("/api/onboarding", { method: "POST", as: ana.as });
  const token = await newToken(ana.as);
  const cli = new TestCli();
  await cli.run("login", "--token", token);
  const profile = await cli.run("me", "show", ...OTHER_SERVER);
  expect(profile.code).toBe(2);
  const team = await cli.run("use", "Other", ...OTHER_SERVER);
  expect(team.code).toBe(2);
  const insecure = await cli.run("me", "show", "--url", "http://other.example");
  expect(insecure.err).toContain("HTTPS origin");
  const same = await cli.run("me", "show", "--url", `${TEST_ORIGIN}/`);
  expect(same.code).toBe(0);
  delete cli.config.url;
  const standard = await cli.run("me", "show", "--url", "https://apigate.dev");
  expect(standard.code).toBe(2);
  const again = await cli.run("login", "--token", token);
  expect(again.code).toBe(0);
  const signedIn = await cli.run("me", "show");
  expect(signedIn.json()).toHaveProperty("user.email", "cli-ana@example.com");
});

it("saves the default team next to the server it belongs to", async () => {
  const ana = await signIn("cli-ana@example.com", "Ana", "Lopez");
  await request("/api/onboarding", { method: "POST", as: ana.as });
  const [team] = await readTeams(ana.as);
  const cli = new TestCli({ env: { APIGATE_TOKEN: await newToken(ana.as) } });
  const used = await cli.run("use", team.id);
  expect(used.code).toBe(0);
  expect(cli.config).toEqual({ team: team.id, url: TEST_ORIGIN });
  const other = await cli.run("use", ...OTHER_SERVER);
  expect(other.out).toContain("No default team");
});

it("rejects bad input before sending and explains it", async () => {
  const cy = await signIn("cli-cy@example.com", "Cy", "Ng");
  await request("/api/onboarding", { method: "POST", as: cy.as });
  const cli = new TestCli({ env: { APIGATE_TOKEN: await newToken(cy.as) } });
  const missing = await cli.run("keys", "create");
  expect(missing.code).toBe(1);
  expect(missing.err).toBe("error: Missing --name\n");
  const date = await cli.run("tokens", "create", "--name", "x", "--expires-at", "soon");
  expect(date.err).toContain("must be a number");
  const unknown = await cli.run("nope");
  expect(unknown.err).toContain('Unknown command "nope"');
  const argument = await cli.run("keys", "delete");
  expect(argument.err).toContain("<keyId>");
  const help = await cli.run("keys", "create", "--help");
  expect(help.out).toContain("Usage: apigate keys create");
  const server = await cli.run("teams", "rename", "--name", " ", "--team", "tm_xxxxxxxxxxxxxxxx");
  expect(server.code).toBe(1);
});
