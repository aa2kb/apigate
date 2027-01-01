import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createDb } from "../../../db/client";
import type { AuditEvent, User } from "../../../db/schema";
import { auditEvents, users } from "../../../db/schema";
import { requirePresent } from "../../lib/require-present";
import { userForSession } from "../../services/clerk-users";
import { request } from "../../test/request";
import type { TestUser } from "../../test/sign-in";
import { signIn } from "../../test/sign-in";
import { uniqueEmail } from "../../test/unique-email";
import type { SessionClaims } from "../session-claims";

const MESSAGE = "This email is linked to another account";
const db = createDb(env);
const row = async (address: string): Promise<User> =>
  requirePresent(
    await db.query.users.findFirst({ where: eq(users.email, address) }),
    "test account",
  );
const claims = (address: string, clerkUserId: string): SessionClaims => ({
  clerkUserId,
  email: address,
  firstName: "Race",
  lastName: "Case",
});
const legacyRow = async (id: string, address: string): Promise<void> => {
  const t = new Date();
  await db
    .insert(users)
    .values({ id, email: address, firstName: "Old", lastName: "Row", createdAt: t, updatedAt: t });
};
const refusals = async (userId: string): Promise<AuditEvent[]> =>
  db.query.auditEvents.findMany({
    where: and(eq(auditEvents.action, "member.sign_in_refused"), eq(auditEvents.targetId, userId)),
  });

/** A person with a team, then a second Clerk user holding the same email. */
async function takeover(
  name: string,
): Promise<{ owner: TestUser; intruder: TestUser; user: User }> {
  const owner = await signIn(uniqueEmail(name), "Nadia", "Haddad");
  expect((await request("/api/onboarding", { method: "POST", as: owner.as })).status).toBe(200);
  const intruder = await signIn(
    { email: owner.email, clerkUserId: `user_other_${crypto.randomUUID()}` },
    "Someone",
    "Else",
  );
  return { owner, intruder, user: await row(owner.email) };
}

afterEach(() => vi.restoreAllMocks());

describe("an email already linked to another Clerk user", () => {
  it("is refused on every signed-in call and leaves the account untouched", async () => {
    const { owner, intruder, user } = await takeover("kept");
    for (const [method, path] of [
      ["GET", "/api/me"],
      ["POST", "/api/onboarding"],
    ] as const) {
      const res = await request(path, { method, as: intruder.as });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: { code: "conflict", message: MESSAGE } });
    }
    expect(await row(owner.email)).toMatchObject({
      id: user.id,
      clerkUserId: owner.clerkUserId,
      firstName: "Nadia",
      lastName: "Haddad",
    });
    expect((await request("/api/me", { as: owner.as })).status).toBe(200);
  });

  it("is noted once in the team's activity, without any email", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { owner, intruder, user } = await takeover("noted");
    await request("/api/me", { as: intruder.as });
    await request("/api/me", { as: intruder.as });
    const events = await refusals(user.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      actorUserId: null,
      source: "system",
      metadata: { name: "Nadia Haddad" },
    });
    expect(warn).toHaveBeenCalledWith(expect.any(String));
    expect(JSON.stringify([events, warn.mock.calls])).not.toContain(owner.email);
  });

  it("links the new Clerk user after an operator clears clerk_user_id", async () => {
    const { owner, intruder, user } = await takeover("recovered");
    await db.update(users).set({ clerkUserId: null }).where(eq(users.id, user.id));
    expect((await request("/api/me", { as: intruder.as })).status).toBe(200);
    expect(await row(owner.email)).toMatchObject({
      id: user.id,
      clerkUserId: intruder.clerkUserId,
    });
  });
});

describe("competing sign-ins", () => {
  it("lets only one of two parallel sign-ins link an unlinked row", async () => {
    const address = uniqueEmail("unlinked");
    await legacyRow("us_unlinked0000001", address);
    const results = await Promise.allSettled([
      userForSession(db, claims(address, "user_race_a")),
      userForSession(db, claims(address, "user_race_b")),
    ]);
    expect(results.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { message: MESSAGE },
    });
  });

  it("lets only one of two parallel first requests create the account", async () => {
    const address = uniqueEmail("first");
    const results = await Promise.allSettled([
      userForSession(db, claims(address, "user_first_a")),
      userForSession(db, claims(address, "user_first_b")),
    ]);
    expect(results.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { message: MESSAGE },
    });
  });

  it("still serves parallel requests of the same Clerk user", async () => {
    const address = uniqueEmail("same");
    const [first, second] = await Promise.all([
      userForSession(db, claims(address, "user_same")),
      userForSession(db, claims(address, "user_same")),
    ]);
    expect(first.id).toBe(second.id);
  });
});
