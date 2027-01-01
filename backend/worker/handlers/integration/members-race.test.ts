/** Membership changes sent at the same moment: a team keeps an owner, and an admin never removes one. */
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";

import { createDb } from "../../../db/client";
import { MeSchema, MemberSchema } from "../../schemas";
import { removeMember } from "../../services/members";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import type { TestUser } from "../../test/sign-in";
import { teamWithRoles } from "../../test/team";
import type { TeamPeople } from "../../test/team";

vi.mock("../../email/send", () => ({ sendEmail: vi.fn(), sendEmailLater: vi.fn() }));

const RUNS = 20;

const userId = async (user: TestUser): Promise<string> =>
  (await readReply(await request("/api/me", { as: user.as }), MeSchema)).user.id;
const base = (people: TeamPeople): string => `/api/teams/${people.teamId}/members`;

type RoleChange = { target: string; role: "member" | "owner" };
const setRole = (
  people: TeamPeople,
  by: TestUser,
  { target, role }: RoleChange,
): Promise<Response> =>
  request(`${base(people)}/${target}`, { method: "PATCH", as: by.as, json: { role } });
const removeUser = (people: TeamPeople, by: TestUser, target: string): Promise<Response> =>
  request(`${base(people)}/${target}`, { method: "DELETE", as: by.as });
/** Read by the third person, who stays on the team in every case. */

const listPeople = async (
  people: TeamPeople,
  by: TestUser,
): Promise<ReturnType<typeof MemberSchema.parse>[]> =>
  readReply(await request(base(people), { as: by.as }), MemberSchema.array());
/** A team with two owners (ownerId, otherOwnerId) and a plain member. */
async function twoOwners(
  tag: string,
): Promise<{ people: TeamPeople; ownerId: string; otherOwnerId: string }> {
  const people = await teamWithRoles(tag);
  const [ownerId, otherOwnerId] = [await userId(people.owner), await userId(people.admin)];
  expect(
    (await setRole(people, people.owner, { target: otherOwnerId, role: "owner" })).status,
  ).toBe(200);
  return { people, ownerId, otherOwnerId };
}

type Pair = (t: Awaited<ReturnType<typeof twoOwners>>) => [Promise<Response>, Promise<Response>];
const cases: [string, Pair][] = [
  [
    "both leave",
    ({ people, ownerId, otherOwnerId }) => [
      removeUser(people, people.owner, ownerId),
      removeUser(people, people.admin, otherOwnerId),
    ],
  ],
  [
    "both step down",
    ({ people, ownerId, otherOwnerId }) => [
      setRole(people, people.owner, { target: ownerId, role: "member" }),
      setRole(people, people.admin, { target: otherOwnerId, role: "member" }),
    ],
  ],
  [
    "each demotes the other",
    ({ people, ownerId, otherOwnerId }) => [
      setRole(people, people.owner, { target: otherOwnerId, role: "member" }),
      setRole(people, people.admin, { target: ownerId, role: "member" }),
    ],
  ],
  [
    "each removes the other",
    ({ people, ownerId, otherOwnerId }) => [
      removeUser(people, people.owner, otherOwnerId),
      removeUser(people, people.admin, ownerId),
    ],
  ],
];

describe("two owners acting at once", () => {
  it.each(cases)(
    "%s: one succeeds, one gets 409, an owner remains",
    async (name, pair) => {
      for (let i = 0; i < RUNS; i++) {
        const team = await twoOwners(`race-${name.replaceAll(" ", "-")}-${i}`);
        const statuses = (await Promise.all(pair(team)))
          .map((r) => r.status)
          .toSorted((left, right) => left - right);
        expect(statuses).toEqual([200, 409]);
        expect(
          (await listPeople(team.people, team.people.member)).filter((m) => m.role === "owner"),
        ).toHaveLength(1);
      }
    },
    120_000,
  );
});

describe("an admin removing someone who is being made an owner", () => {
  it("never removes an owner", async () => {
    for (let i = 0; i < RUNS; i++) {
      const people = await teamWithRoles(`race-promote-${i}`);
      const target = await userId(people.member);
      const [promoted, removed] = await Promise.all([
        setRole(people, people.owner, { target, role: "owner" }),
        removeUser(people, people.admin, target),
      ]);
      expect([promoted.status, removed.status].filter((s) => s === 200)).toHaveLength(1);
      const row = (await listPeople(people, people.owner)).find((m) => m.userId === target);
      expect(row?.role).toBe(removed.status === 200 ? undefined : "owner");
    }
  }, 120_000);

  it("is refused by the delete itself when the target is already an owner", async () => {
    const { people, otherOwnerId } = await twoOwners("race-guard");
    await expect(
      removeMember(
        createDb(env),
        { teamId: people.teamId, userId: otherOwnerId },
        { byAdmin: true },
      ),
    ).rejects.toMatchObject({ status: 409, message: "Only owners can change another owner" });
    expect(
      (await listPeople(people, people.owner)).find((m) => m.userId === otherOwnerId)?.role,
    ).toBe("owner");
  });
});
