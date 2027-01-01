import { afterEach, expect, it, vi } from "vitest";

import { cliShapes } from "../../../backend/worker/test/cli-shapes";
import { request } from "../../../backend/worker/test/request";
import { teamEndpoint } from "../team-endpoint";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

type EndpointUser = Awaited<ReturnType<typeof teamEndpoint>> & { readonly profileId: string };

const SECTIONS = [
  { name: "profile", property: "user" },
  { name: "totals", property: "requests" },
  { name: "trend", property: "trend" },
  { name: "activity", property: "activity" },
];

afterEach(() => {
  vi.restoreAllMocks();
});

/** An endpoint that reads the caller from a header, with one person who called it once. */
async function endpointWithUser(tag: string): Promise<EndpointUser> {
  const team = await teamEndpoint(tag);
  const { id, memberCli, ownerCli, people } = team;
  const created = await ownerCli.run("keys", "create", "--name", "Test server");
  const { key, record } = created.read(cliShapes.key);
  const rule = JSON.stringify({
    kind: "person",
    automatic: false,
    server: { namespace: "crm", keyId: record.id, overwritesClientInput: true },
    fields: { id: { from: "header", path: "x-user-id" } },
  });
  const preview = await ownerCli.run("identity", "preview", id, "--rule", rule);
  expect(preview.json()).toHaveProperty("sample.0.value", "[redacted]");
  const edit = ["identity", "set", id, "--rule", rule, "--revision", "0"];
  const denied = await memberCli.run(...edit);
  expect(denied.code).toBe(3);
  const saved = await ownerCli.run(...edit);
  expect(saved.json()).toEqual({ ok: true });
  const shown = await ownerCli.run("identity", "get", id);
  expect(shown.json()).toHaveProperty("rule", JSON.parse(rule));
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));
  await request(`/${people.teamId}/${id}/api/router/me`, {
    as: `Bearer ${key}`,
    headers: { "x-user-id": "Test-42" },
  });
  const users = await memberCli.run("users", "list", "--integration-id", id);
  const viaApi = await request(`/api/teams/${people.teamId}/users`, { as: people.member.as });
  expect(users.json()).toEqual(await viaApi.json());
  return { ...team, profileId: users.read(cliShapes.users).users[0].profileId };
}

it("shows each section of a user's profile to the team only", async () => {
  const { memberCli, people, profileId } = await endpointWithUser("cli-identity");
  const profilePath = `/api/teams/${people.teamId}/users/${profileId}`;
  for (const { name, property } of SECTIONS) {
    const section = ["--section", name, "--offset", "0"];
    const shown = await memberCli.run("users", "get", profileId, ...section);
    expect(shown.json()).toHaveProperty(property);
    if (name !== "profile") expect(shown.json()).not.toHaveProperty("user");
    const hidden = await request(`${profilePath}?section=${name}`, { as: people.outsider.as });
    expect(hidden.status).toBe(404);
  }
  const hidden = await request(profilePath, { as: people.outsider.as });
  expect(hidden.status).toBe(404);
});

it("filters a user's requests, and lets only the owner delete the user", async () => {
  const { memberCli, ownerCli, profileId } = await endpointWithUser("cli-users");
  const totals = await memberCli.run("analytics", "show", "--section", "totals");
  expect(totals.json()).toHaveProperty("totals");
  const entries = await memberCli.run("analytics", "logs", "--section", "entries");
  expect(entries.json()).not.toHaveProperty("volume");
  const filters = ["--range", "24h", "--errors-only", "true"];
  const failed = await memberCli.run("users", "get", profileId, ...filters);
  expect(failed.json()).toMatchObject({ requests: 1, activity: [] });
  const denied = await memberCli.run("users", "delete", profileId);
  expect(denied.code).toBe(3);
  const retention = await ownerCli.run("users", "retention", "--days", "1");
  expect(retention.json()).toEqual({ ok: true });
  const removed = await ownerCli.run("users", "delete", profileId);
  expect(removed.json()).toEqual({ ok: true });
});
