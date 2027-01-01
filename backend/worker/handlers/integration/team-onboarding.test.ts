import { beforeEach, expect, it, vi } from "vitest";

import { ActivityPageSchema } from "../../schemas-activity";
import { sentEmails } from "../../test/fake-email";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { person, json, profile, onboard } from "../test/team-invitations";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
beforeEach(() => void sentEmails.splice(0));

it("rejects requests without a session", async () => {
  const res = await request("/api/me");
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({
    error: { code: "unauthorized", message: "Sign in required" },
  });
});

it("creates the user on first call and a personal team named First Last at onboarding (once)", async () => {
  const jane = await person("Jane", "Doe");
  const me = await profile(jane.as);
  expect(me.user).toMatchObject({ email: jane.email, firstName: "Jane", lastName: "Doe" });
  expect(me.user.id).toMatch(/^us_/);
  expect(me.teams).toEqual([]);

  const first = await onboard(jane.as);
  expect(first.createdTeam).toMatchObject({ name: "Jane Doe", isPersonal: true, role: "owner" });
  expect(first.createdTeam?.id).toMatch(/^tm_/);

  const second = await onboard(jane.as);
  expect(second.createdTeam).toBeNull();
  expect(second.teams).toHaveLength(1);
});

it("creates one personal team when onboarding runs concurrently", async () => {
  const kim = await person("Kim", "Lee");
  await request("/api/me", { as: kim.as });
  const results = await Promise.all(
    [1, 2, 3].map(() => request("/api/onboarding", { method: "POST", as: kim.as })),
  );
  expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
  const me = await profile(kim.as);
  expect(me.teams).toHaveLength(1);
  const [team] = me.teams;
  if (!team) throw new Error("Expected one team");
  const { events } = await readReply(
    await request(`/api/teams/${team.id}/activity`, { as: kim.as }),
    ActivityPageSchema,
  );
  expect(events.filter((event) => event.action === "team.created")).toHaveLength(1);
});

it("creates extra teams", async () => {
  const user = await person("Multi", "Team");
  await request("/api/onboarding", { method: "POST", as: user.as });
  const created = await request("/api/teams", {
    method: "POST",
    as: user.as,
    json: { name: "  Data team " },
  });
  expect(created.status).toBe(201);
  expect(await json(created)).toHaveProperty("name", "Data team");
  expect(await json(await request("/api/teams", { as: user.as }))).toHaveLength(2);
  expect(
    (await request("/api/teams", { method: "POST", as: user.as, json: { name: "" } })).status,
  ).toBe(400);
});
