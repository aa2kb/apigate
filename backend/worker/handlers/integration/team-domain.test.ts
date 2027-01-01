import { env } from "cloudflare:workers";
import { expect, it as bare, vi } from "vitest";

import { createDb } from "../../../db/client";
import { teamMembers } from "../../../db/schema";
import { now } from "../../lib/time";
import { MeSchema } from "../../schemas";
import { ActivityPageSchema } from "../../schemas-activity";
import { fakeProvider } from "../../test/fake-provider";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { signIn } from "../../test/sign-in";
import type { TestUser } from "../../test/sign-in";
import { uniqueEmail } from "../../test/unique-email";
import { domainTeam } from "../test/domain-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
vi.mock("../../services/cloudflare-saas", async () =>
  (await import("../../test/fake-saas")).fakeSaasModule(),
);

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const json = (res: Response): Promise<unknown> => res.json();
const db = (): ReturnType<typeof createDb> => createDb(env);
/** Adds a plain member to the team (no invitation round trip). */
async function addMember(teamId: string): Promise<TestUser> {
  const member = await signIn(uniqueEmail("dommember"), "Mo", "Member");
  const me = await readReply(await request("/api/me", { as: member.as }), MeSchema);
  await db()
    .insert(teamMembers)
    .values({ teamId, userId: me.user.id, role: "member", joinedAt: now() });
  return member;
}

it("gives every new team a random team domain", async () => {
  const { view } = await domainTeam();
  const domain = await view();
  expect(domain.slug).toMatch(/^[0-9a-z]{8}$/);
  expect(domain).toMatchObject({
    teamHost: `${domain.slug}.localhost`,
    primaryHost: `${domain.slug}.localhost`,
    gatewayOrigin: `http://${domain.slug}.localhost:5188`,
    cnameTarget: "edge.example.test",
    maxCustomDomains: 5,
    customDomains: [],
  });
});

it("lets admins change the label; checks format, reserved names and other teams", async () => {
  const team = await domainTeam();
  const other = await domainTeam();
  const takenSlug = (await other.view()).slug;
  const changeSlug = (slug: string): Promise<Response> =>
    request(`${team.base}/slug`, { method: "PATCH", as: team.owner.as, json: { slug } });

  expect((await changeSlug("x")).status).toBe(400);
  expect(await json(await changeSlug("www"))).toEqual({
    error: { code: "invalid_request", message: "This name is reserved" },
  });
  expect((await changeSlug("TEST-RESERVED")).status).toBe(400);
  expect((await changeSlug(takenSlug)).status).toBe(409);
  expect(
    await json(await request(`${team.base}/slug-check?slug=${takenSlug}`, { as: team.owner.as })),
  ).toEqual({ slug: takenSlug, available: false, reason: "Already taken" });

  const wanted = `acme-1`;
  expect(
    await json(
      await request(`${team.base}/slug-check?slug=${wanted.toUpperCase()}`, { as: team.owner.as }),
    ),
  ).toEqual({ slug: wanted, available: true, reason: null });
  const res = await changeSlug(` ${wanted.toUpperCase()} `);
  expect(res.status).toBe(200);
  expect(await json(res)).toMatchObject({ slug: wanted, teamHost: `${wanted}.localhost` });

  const events = await readReply(
    await request(`/api/teams/${team.team.id}/activity`, { as: team.owner.as }),
    ActivityPageSchema,
  );
  expect(events.events[0]).toMatchObject({
    action: "domain.slug_changed",
    metadata: { to: wanted },
  });
});

it("lets members read domains but not change them", async () => {
  const ctx = await domainTeam();
  const member = await addMember(ctx.team.id);
  expect((await request(ctx.base, { as: member.as })).status).toBe(200);
  expect(
    (
      await request(`${ctx.base}/slug`, {
        method: "PATCH",
        as: member.as,
        json: { slug: "member-try" },
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await request(ctx.base, {
        method: "POST",
        as: member.as,
        json: { hostname: "api.member.com" },
      })
    ).status,
  ).toBe(403);
});
