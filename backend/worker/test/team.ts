import { expect } from "vitest";

import { request } from "./request";
import { signIn } from "./sign-in";
import type { TestUser } from "./sign-in";

const json = async (res: Response) => (await res.json()) as any;

export type TeamPeople = {
  teamId: string;
  owner: TestUser;
  admin: TestUser;
  member: TestUser;
  outsider: TestUser;
};

/** A team with one person per role plus an outsider. The test file must mock ../email/send. */
export async function teamWithRoles(tag: string): Promise<TeamPeople> {
  const person = (role: string) => signIn(`${tag}-${role}@example.com`, tag, role);
  const owner = await person("owner");
  const { createdTeam } = await json(
    await request("/api/onboarding", { method: "POST", as: owner.as }),
  );
  const join = async (role: "admin" | "member") => {
    const invitation = await json(
      await request(`/api/teams/${createdTeam.id}/invitations`, {
        method: "POST",
        as: owner.as,
        json: { email: `${tag}-${role}@example.com`, role },
      }),
    );
    const user = await person(role);
    await request("/api/me", { as: user.as });
    expect(
      (await request(`/api/invitations/${invitation.id}/accept`, { method: "POST", as: user.as }))
        .status,
    ).toBe(200);
    return user;
  };
  const admin = await join("admin");
  const member = await join("member");
  const outsider = await person("outsider");
  await request("/api/me", { as: outsider.as });
  return { teamId: createdTeam.id, owner, admin, member, outsider };
}
