/** Membership changes sent at the same moment: a team keeps an owner, and an admin never removes one. */
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";

import { createDb } from "../../db/client";
import { removeMember } from "../services/members";
import { request } from "../test/request";
import type { TestUser } from "../test/sign-in";
import { teamWithRoles } from "../test/team";
import type { TeamPeople } from "../test/team";

vi.mock("../email/send", () => ({ sendEmail: vi.fn(), sendEmailLater: vi.fn() }));

const RUNS = 20;
type Listed = { userId: string; role: string };

const userId = async (u: TestUser): Promise<string> =>
  ((await (await request("/api/me", { as: u.as })).json()) as { user: { id: string } }).user.id;
const base = (p: TeamPeople): string => `/api/teams/${p.teamId}/members`;
const setRole = (p: TeamPeople, by: TestUser, target: string, role: string): Promise<Response> =>
  request(`${base(p)}/${target}`, { method: "PATCH", as: by.as, json: { role } });
const remove = (p: TeamPeople, by: TestUser, target: string): Promise<Response> =>
  request(`${base(p)}/${target}`, { method: "DELETE", as: by.as });
/** Read by the third person, who stays on the team in every case. */
const list = async (p: TeamPeople, by: TestUser): Promise<Listed[]> =>
  (await (await request(base(p), { as: by.as })).json()) as Listed[];

/** A team with two owners (a, b) and a plain member. */
async function twoOwners(tag: string): Promise<{ p: TeamPeople; a: string; b: string }> {
  const p = await teamWithRoles(tag);
  const [a, b] = [await userId(p.owner), await userId(p.admin)];
  expect((await setRole(p, p.owner, b, "owner")).status).toBe(200);
  return { p, a, b };
}

type Pair = (t: Awaited<ReturnType<typeof twoOwners>>) => [Promise<Response>, Promise<Response>];
const cases: [string, Pair][] = [
  ["both leave", ({ p, a, b }) => [remove(p, p.owner, a), remove(p, p.admin, b)]],
  [
    "both step down",
    ({ p, a, b }) => [setRole(p, p.owner, a, "member"), setRole(p, p.admin, b, "member")],
  ],
  [
    "each demotes the other",
    ({ p, a, b }) => [setRole(p, p.owner, b, "member"), setRole(p, p.admin, a, "member")],
  ],
  ["each removes the other", ({ p, a, b }) => [remove(p, p.owner, b), remove(p, p.admin, a)]],
];

describe("two owners acting at once", () => {
  it.each(cases)(
    "%s: one succeeds, one gets 409, an owner remains",
    async (name, pair) => {
      for (let i = 0; i < RUNS; i++) {
        const team = await twoOwners(`race-${name.replaceAll(" ", "-")}-${i}`);
        const statuses = (await Promise.all(pair(team))).map((r) => r.status).sort();
        expect(statuses).toEqual([200, 409]);
        expect((await list(team.p, team.p.member)).filter((m) => m.role === "owner")).toHaveLength(
          1,
        );
      }
    },
    120_000,
  );
});

describe("an admin removing someone who is being made an owner", () => {
  it("never removes an owner", async () => {
    for (let i = 0; i < RUNS; i++) {
      const p = await teamWithRoles(`race-promote-${i}`);
      const target = await userId(p.member);
      const [promoted, removed] = await Promise.all([
        setRole(p, p.owner, target, "owner"),
        remove(p, p.admin, target),
      ]);
      expect([promoted.status, removed.status].filter((s) => s === 200)).toHaveLength(1);
      const row = (await list(p, p.owner)).find((m) => m.userId === target);
      expect(row?.role).toBe(removed.status === 200 ? undefined : "owner");
    }
  }, 120_000);

  it("is refused by the delete itself when the target is already an owner", async () => {
    const { p, b } = await twoOwners("race-guard");
    await expect(removeMember(createDb(env), p.teamId, b, { byAdmin: true })).rejects.toMatchObject(
      { status: 409, message: "Only owners can change another owner" },
    );
    expect((await list(p, p.owner)).find((m) => m.userId === b)?.role).toBe("owner");
  });
});
