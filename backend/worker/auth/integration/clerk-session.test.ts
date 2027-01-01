import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createDb } from "../../../db/client";
import { users } from "../../../db/schema";
import { UserId } from "../../schema-fields";
import { UserSchema, MeSchema } from "../../schemas";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { sessionToken, signIn } from "../../test/sign-in";
import { uniqueEmail } from "../../test/unique-email";
import { authorizedParties } from "../authorized-parties";
import { bearerToken } from "../bearer-token";
import { verifySession } from "../clerk";
import { toSessionClaims } from "../session-claims";

const currentOrLegacyId = UserId.or(z.literal("us_legacy000000001"));
const session = MeSchema.extend({ user: UserSchema.extend({ id: currentOrLegacyId }) });
const me = async (as: string): Promise<z.output<typeof session>["user"]> =>
  (await readReply(await request("/api/me", { as }), session)).user;
const status = async (as?: string): Promise<number> =>
  (await request("/api/me", as ? { as } : {})).status;

describe("Clerk session on the API", () => {
  it("creates the user on the first call and reuses it afterwards", async () => {
    const ana = await signIn(uniqueEmail("ana"), "Ana", "Silva");
    const first = await me(ana.as);
    expect(first).toMatchObject({ email: ana.email, firstName: "Ana", lastName: "Silva" });
    expect(first.id).toMatch(/^us_/);
    expect((await me((await signIn(ana.email, "Ana", "Silva")).as)).id).toBe(first.id);
  });

  it("links an existing row (from before Clerk) by email instead of creating a new one", async () => {
    const address = uniqueEmail("old");
    const db = createDb(env);
    const t = new Date();
    await db.insert(users).values({
      id: "us_legacy000000001",
      email: address,
      firstName: "Old",
      lastName: "Name",
      createdAt: t,
      updatedAt: t,
    });
    const user = await me((await signIn(address, "New", "Name")).as);
    expect(user).toMatchObject({ id: "us_legacy000000001", firstName: "New" });
  });

  it("follows email and name changes made in Clerk", async () => {
    const pia = await signIn(uniqueEmail("pia"), "Pia", "Lang");
    const id = (await me(pia.as)).id;
    const moved = await signIn(
      { email: uniqueEmail("pia.new"), clerkUserId: pia.clerkUserId },
      " Pia ",
      "Lang-Berg",
    );
    expect(await me(moved.as)).toMatchObject({
      id,
      email: moved.email,
      firstName: "Pia",
      lastName: "Lang-Berg",
    });
  });

  it("keeps the old email when another user already has the new one", async () => {
    const taken = await signIn(uniqueEmail("taken"));
    await me(taken.as);
    const ola = await signIn(uniqueEmail("ola"));
    const id = (await me(ola.as)).id;
    expect(
      await me((await signIn({ email: taken.email, clerkUserId: ola.clerkUserId })).as),
    ).toMatchObject({ id, email: ola.email });
  });
});

describe("Clerk token validation", () => {
  it("refuses missing, invalid, expired and pending tokens", async () => {
    const claims = { sub: "user_x1", email: uniqueEmail("x") };
    expect(await status()).toBe(401);
    expect(await status("Bearer not-a-token")).toBe(401);
    expect(await status(`Bearer ${await sessionToken(claims, -120)}`)).toBe(401);
    expect(await status(`Bearer ${await sessionToken({ ...claims, sts: "pending" })}`)).toBe(401);
    expect(await status(`Bearer ${await sessionToken({ sub: "user_x2" })}`)).toBe(401);
    expect(await status(`Bearer ${await sessionToken(claims)}`)).toBe(200);
  });
});

describe("Clerk helpers", () => {
  it("fails loudly when a token arrives and no Clerk key is configured", async () => {
    const headers = new Headers({ authorization: "Bearer some.token.value" });
    await expect(verifySession({}, headers)).rejects.toThrow("CLERK_SECRET_KEY is missing");
    expect(await verifySession({}, new Headers())).toBeNull();
  });

  it("reads the bearer token", () => {
    expect(bearerToken(new Headers({ authorization: "Bearer abc.def" }))).toBe("abc.def");
    expect(bearerToken(new Headers({ authorization: "Basic abc" }))).toBeNull();
    expect(bearerToken(new Headers())).toBeNull();
  });

  it("checks authorized parties only when configured", () => {
    expect(authorizedParties({})).toBeUndefined();
    expect(
      authorizedParties({ CLERK_AUTHORIZED_PARTIES: "https://apigate.dev, https://x.dev" }),
    ).toEqual(["https://apigate.dev", "https://x.dev"]);
  });

  it("normalises claims", () => {
    expect(
      toSessionClaims({ sub: "user_1", email: " Ana@Example.com ", first_name: null }),
    ).toEqual({ clerkUserId: "user_1", email: "ana@example.com", firstName: "", lastName: "" });
    expect(toSessionClaims({ sub: "sess_1", email: "a@b.co" })).toBeNull();
  });
});
