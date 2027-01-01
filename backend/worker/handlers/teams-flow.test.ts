import { beforeEach, describe, expect, it, vi } from "vitest";

import { sentEmails } from "../test/fake-email";
import { request } from "../test/request";
import { signIn } from "../test/sign-in";
import { uniqueEmail } from "../test/unique-email";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

/** A fresh signed-in user per test (each file shares a Postgres database). */
function person(first: string, last: string) {
  return signIn(uniqueEmail(first.toLowerCase()), first, last);
}

const json = async (res: Response) => (await res.json()) as any;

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
    const me = await json(await request("/api/me", { as: jane.as }));
    expect(me.user).toMatchObject({ email: jane.email, firstName: "Jane", lastName: "Doe" });
    expect(me.user.id).toMatch(/^us_/);
    expect(me.teams).toEqual([]);

    const first = await json(await request("/api/onboarding", { method: "POST", as: jane.as }));
    expect(first.createdTeam).toMatchObject({ name: "Jane Doe", isPersonal: true, role: "owner" });
    expect(first.createdTeam.id).toMatch(/^tm_/);

    const second = await json(await request("/api/onboarding", { method: "POST", as: jane.as }));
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
    const me = await json(await request("/api/me", { as: kim.as }));
    expect(me.teams).toHaveLength(1);
    const { events } = await json(
      await request(`/api/teams/${me.teams[0].id}/activity`, { as: kim.as }),
    );
    expect(events.filter((e: { action: string }) => e.action === "team.created")).toHaveLength(1);
  });

  it("invites by email; the invitee sees it at onboarding instead of getting a personal team", async () => {
    const owner = await person("Olivia", "Owner");
    const { createdTeam: team } = await json(
      await request("/api/onboarding", { method: "POST", as: owner.as }),
    );
    const inviteeEmail = "newbie@example.com";

    const invited = await request(`/api/teams/${team.id}/invitations`, {
      method: "POST",
      as: owner.as,
      json: { email: inviteeEmail, role: "admin" },
    });
    expect(invited.status).toBe(201);
    const invitation = await json(invited);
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
    const onboarding = await json(
      await request("/api/onboarding", { method: "POST", as: newbie.as }),
    );
    expect(onboarding.createdTeam).toBeNull();
    expect(onboarding.invitations.map((i: any) => i.id)).toEqual([invitation.id]);

    const joined = await json(
      await request(`/api/invitations/${invitation.id}/accept`, { method: "POST", as: newbie.as }),
    );
    expect(joined).toMatchObject({ id: team.id, role: "admin" });
    const again = await request(`/api/invitations/${invitation.id}/accept`, {
      method: "POST",
      as: newbie.as,
    });
    expect(again.status).toBe(409);

    const members = await json(await request(`/api/teams/${team.id}/members`, { as: newbie.as }));
    expect(members.map((m: any) => [m.firstName, m.role])).toEqual([
      ["Olivia", "owner"],
      ["New", "admin"],
    ]);
  });

  it("someone else's invitation can't be accepted", async () => {
    const owner = await person("Al", "Pha");
    const other = await person("Eve", "Il");
    const { createdTeam: team } = await json(
      await request("/api/onboarding", { method: "POST", as: owner.as }),
    );
    await request("/api/me", { as: other.as });
    const inv = await json(
      await request(`/api/teams/${team.id}/invitations`, {
        method: "POST",
        as: owner.as,
        json: { email: "x@example.com" },
      }),
    );
    expect(
      (await request(`/api/invitations/${inv.id}/accept`, { method: "POST", as: other.as })).status,
    ).toBe(404);
  });

  it("enforces roles and hides teams from non-members", async () => {
    const owner = await person("Rita", "Role");
    const outsider = await person("Out", "Sider");
    const { createdTeam: team } = await json(
      await request("/api/onboarding", { method: "POST", as: owner.as }),
    );
    await request("/api/me", { as: outsider.as });

    expect((await request(`/api/teams/${team.id}`, { as: outsider.as })).status).toBe(404);
    expect((await request(`/api/teams/tm_${"0".repeat(16)}`, { as: owner.as })).status).toBe(404);
    expect((await request(`/api/teams/not-an-id`, { as: owner.as })).status).toBe(404);

    const memberEmail = "member@example.com";
    const inv = await json(
      await request(`/api/teams/${team.id}/invitations`, {
        method: "POST",
        as: owner.as,
        json: { email: memberEmail },
      }),
    );
    const member = await signIn(memberEmail, "Mem", "Ber");
    await request("/api/me", { as: member.as });
    await request(`/api/invitations/${inv.id}/accept`, { method: "POST", as: member.as });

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
    expect(renamed.name).toBe("Platform");
  });

  it("keeps at least one owner and lets members leave", async () => {
    const owner = await person("Last", "Owner");
    const { createdTeam: team } = await json(
      await request("/api/onboarding", { method: "POST", as: owner.as }),
    );
    const me = await json(await request("/api/me", { as: owner.as }));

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
    const inv = await json(
      await request(`/api/teams/${team.id}/invitations`, {
        method: "POST",
        as: owner.as,
        json: { email },
      }),
    );
    const leaver = await signIn(email, "Lea", "Ver");
    const leaverMe = await json(await request("/api/me", { as: leaver.as }));
    await request(`/api/invitations/${inv.id}/accept`, { method: "POST", as: leaver.as });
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
    const { createdTeam: team } = await json(
      await request("/api/onboarding", { method: "POST", as: owner.as }),
    );
    const inv = await json(
      await request(`/api/teams/${team.id}/invitations`, {
        method: "POST",
        as: owner.as,
        json: { email: "r@example.com" },
      }),
    );
    expect(
      (
        await request(`/api/teams/${team.id}/invitations/${inv.id}`, {
          method: "DELETE",
          as: owner.as,
        })
      ).status,
    ).toBe(200);
    expect(
      await json(await request(`/api/teams/${team.id}/invitations`, { as: owner.as })),
    ).toEqual([]);
    const { events } = await json(
      await request(`/api/teams/${team.id}/activity`, { as: owner.as }),
    );
    expect(events.map((e: any) => e.action)).toEqual([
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
    expect((await json(created)).name).toBe("Data team");
    expect(await json(await request("/api/teams", { as: u.as }))).toHaveLength(2);
    expect(
      (await request("/api/teams", { method: "POST", as: u.as, json: { name: "" } })).status,
    ).toBe(400);
  });
});
