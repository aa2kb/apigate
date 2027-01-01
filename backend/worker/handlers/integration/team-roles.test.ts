import { beforeEach, expect, it, vi } from "vitest";

import { sentEmails } from "../../test/fake-email";
import { request } from "../../test/request";
import { signIn } from "../../test/sign-in";
import { person, json, profile, personalTeam, invite } from "../test/team-invitations";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
beforeEach(() => void sentEmails.splice(0));

it("enforces roles and hides teams from non-members", async () => {
  const owner = await person("Rita", "Role");
  const outsider = await person("Out", "Sider");
  const team = await personalTeam(owner.as);
  await request("/api/me", { as: outsider.as });

  expect((await request(`/api/teams/${team.id}`, { as: outsider.as })).status).toBe(404);
  expect((await request(`/api/teams/tm_${"0".repeat(16)}`, { as: owner.as })).status).toBe(404);
  expect((await request(`/api/teams/not-an-id`, { as: owner.as })).status).toBe(404);

  const memberEmail = "member@example.com";
  const invitationId = await invite(team.id, owner.as, memberEmail);
  const member = await signIn(memberEmail, "Mem", "Ber");
  await request("/api/me", { as: member.as });
  await request(`/api/invitations/${invitationId}/accept`, { method: "POST", as: member.as });

  const create = await request(`/api/teams/${team.id}/integrations`, {
    method: "POST",
    as: member.as,
    json: { upstreamUrl: "https://api.example.com" },
  });
  expect(create.status).toBe(403);
  expect(
    (
      await request(`/api/teams/${team.id}`, {
        method: "PATCH",
        as: member.as,
        json: { name: "Nope" },
      })
    ).status,
  ).toBe(403);
  const renamed = await json(
    await request(`/api/teams/${team.id}`, {
      method: "PATCH",
      as: owner.as,
      json: { name: "Platform" },
    }),
  );
  expect(renamed).toHaveProperty("name", "Platform");
});

it("keeps at least one owner and lets members leave", async () => {
  const owner = await person("Last", "Owner");
  const team = await personalTeam(owner.as);
  const me = await profile(owner.as);

  const leave = await request(`/api/teams/${team.id}/members/${me.user.id}`, {
    method: "DELETE",
    as: owner.as,
  });
  expect(leave.status).toBe(409);
  const demote = await request(`/api/teams/${team.id}/members/${me.user.id}`, {
    method: "PATCH",
    as: owner.as,
    json: { role: "member" },
  });
  expect(demote.status).toBe(409);

  const email = "leaver@example.com";
  const invitationId = await invite(team.id, owner.as, email);
  const leaver = await signIn(email, "Lea", "Ver");
  const leaverMe = await profile(leaver.as);
  await request(`/api/invitations/${invitationId}/accept`, { method: "POST", as: leaver.as });
  expect(
    (
      await request(`/api/teams/${team.id}/members/${leaverMe.user.id}`, {
        method: "DELETE",
        as: leaver.as,
      })
    ).status,
  ).toBe(200);
  expect((await request(`/api/teams/${team.id}`, { as: leaver.as })).status).toBe(404);
});
