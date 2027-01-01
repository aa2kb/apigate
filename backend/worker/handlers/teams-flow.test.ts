import { beforeEach, describe, expect, it, vi } from "vitest";

import { InvitationSchema, MeSchema, MemberSchema, OnboardingSchema } from "../schemas";
import { ActivityPageSchema } from "../schemas-activity";
import { sentEmails } from "../test/fake-email";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { signIn } from "../test/sign-in";
import { uniqueEmail } from "../test/unique-email";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

/** A fresh signed-in user per test (each file shares a Postgres database). */
function person(first: string, last: string): ReturnType<typeof signIn> {
  return signIn(uniqueEmail(first.toLowerCase()), first, last);
}

const json = (res: Response): Promise<unknown> => res.json();
const profile = async (as: string): Promise<ReturnType<typeof MeSchema.parse>> =>
  readReply(await request("/api/me", { as }), MeSchema);
const onboard = async (as: string): Promise<ReturnType<typeof OnboardingSchema.parse>> =>
  readReply(await request("/api/onboarding", { method: "POST", as }), OnboardingSchema);

async function personalTeam(as: string): Promise<{ id: string }> {
  const { createdTeam } = await onboard(as);
  if (!createdTeam) throw new Error("Expected a new personal team");
  return createdTeam;
}

async function invite(teamId: string, as: string, email: string): Promise<string> {
  const path = `/api/teams/${teamId}/invitations`;
  const res = await request(path, { method: "POST", as, json: { email } });
  return (await readReply(res, InvitationSchema)).id;
}

describe("me, onboarding and teams", () => {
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

  it("invites by email; the invitee sees it at onboarding instead of getting a personal team", async () => {
    const owner = await person("Olivia", "Owner");
    const team = await personalTeam(owner.as);
    const inviteeEmail = "newbie@example.com";

    const invited = await request(`/api/teams/${team.id}/invitations`, {
      method: "POST",
      as: owner.as,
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
    expect(
      sentEmails.filter((e) => e.subject.includes(" invited you to ")).map((e) => e.to),
    ).toEqual([inviteeEmail]);

    const dup = await request(`/api/teams/${team.id}/invitations`, {
      method: "POST",
      as: owner.as,
      json: { email: inviteeEmail },
    });
    expect(dup.status).toBe(409);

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
    expect(
      await json(await request(`/api/teams/${team.id}/invitations`, { as: owner.as })),
    ).toEqual([]);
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

  it("creates extra teams", async () => {
    const u = await person("Multi", "Team");
    await request("/api/onboarding", { method: "POST", as: u.as });
    const created = await request("/api/teams", {
      method: "POST",
      as: u.as,
      json: { name: "  Data team " },
    });
    expect(created.status).toBe(201);
    expect(await json(created)).toHaveProperty("name", "Data team");
    expect(await json(await request("/api/teams", { as: u.as }))).toHaveLength(2);
    expect(
      (await request("/api/teams", { method: "POST", as: u.as, json: { name: "" } })).status,
    ).toBe(400);
  });
});
