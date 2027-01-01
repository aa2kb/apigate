import { beforeEach, expect, it, vi } from "vitest";

import { InvitationSchema, MemberSchema } from "../../schemas";
import { ActivityPageSchema } from "../../schemas-activity";
import { sentEmails } from "../../test/fake-email";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { signIn } from "../../test/sign-in";
import { person, json, onboard, personalTeam, invite } from "../test/team-invitations";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
beforeEach(() => void sentEmails.splice(0));

it("invites by email; the invitee sees it at onboarding instead of getting a personal team", async () => {
  const owner = await person("Olivia", "Owner");
  const team = await personalTeam(owner.as);
  const inviteeEmail = "newbie@example.com";
  const invitation = await inviteAdmin(team.id, owner.as, inviteeEmail);
  const newbie = await signIn(inviteeEmail, "New", "Bie");
  const onboarding = await onboard(newbie.as);
  expect(onboarding.createdTeam).toBeNull();
  expect(onboarding.invitations.map((item) => item.id)).toEqual([invitation.id]);

  const joined = await json(
    await request(`/api/invitations/${invitation.id}/accept`, { method: "POST", as: newbie.as }),
  );
  expect(joined).toMatchObject({ id: team.id, role: "admin" });
  const again = await request(`/api/invitations/${invitation.id}/accept`, {
    method: "POST",
    as: newbie.as,
  });
  expect(again.status).toBe(409);

  const response = await request(`/api/teams/${team.id}/members`, { as: newbie.as });
  const members = await readReply(response, MemberSchema.array());
  expect(members.map((member) => [member.firstName, member.role])).toEqual([
    ["Olivia", "owner"],
    ["New", "admin"],
  ]);
});

it("someone else's invitation can't be accepted", async () => {
  const owner = await person("Al", "Pha");
  const other = await person("Eve", "Il");
  const team = await personalTeam(owner.as);
  await request("/api/me", { as: other.as });
  const invitationId = await invite(team.id, owner.as, "x@example.com");
  expect(
    (await request(`/api/invitations/${invitationId}/accept`, { method: "POST", as: other.as }))
      .status,
  ).toBe(404);
});

it("revokes invitations and records an audit trail", async () => {
  const owner = await person("Aud", "It");
  const team = await personalTeam(owner.as);
  const invitationId = await invite(team.id, owner.as, "r@example.com");
  expect(
    (
      await request(`/api/teams/${team.id}/invitations/${invitationId}`, {
        method: "DELETE",
        as: owner.as,
      })
    ).status,
  ).toBe(200);
  expect(await json(await request(`/api/teams/${team.id}/invitations`, { as: owner.as }))).toEqual(
    [],
  );
  const { events } = await readReply(
    await request(`/api/teams/${team.id}/activity`, { as: owner.as }),
    ActivityPageSchema,
  );
  expect(events.map((event) => event.action)).toEqual([
    "member.invitation_revoked",
    "member.invited",
    "team.created",
  ]);
  expect(events[0]).toMatchObject({ source: "user", actor: { email: owner.email } });
});

async function inviteAdmin(
  teamId: string,
  as: string,
  inviteeEmail: string,
): Promise<ReturnType<typeof InvitationSchema.parse>> {
  const invited = await request(`/api/teams/${teamId}/invitations`, {
    method: "POST",
    as,
    json: { email: inviteeEmail, role: "admin" },
  });
  expect(invited.status).toBe(201);
  const invitation = await readReply(invited, InvitationSchema);
  expect(invitation).toMatchObject({
    email: inviteeEmail,
    role: "admin",
    status: "pending",
    teamName: "Olivia Owner",
    invitedByName: "Olivia Owner",
  });
  expect(sentEmails.filter((e) => e.subject.includes(" invited you to ")).map((e) => e.to)).toEqual(
    [inviteeEmail],
  );

  const dup = await request(`/api/teams/${teamId}/invitations`, {
    method: "POST",
    as,
    json: { email: inviteeEmail },
  });
  expect(dup.status).toBe(409);
  return invitation;
}
