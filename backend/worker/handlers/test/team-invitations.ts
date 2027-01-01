import { InvitationSchema, MeSchema, OnboardingSchema } from "../../schemas";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { signIn } from "../../test/sign-in";
import { uniqueEmail } from "../../test/unique-email";

/** A fresh signed-in user per test (each file shares a Postgres database). */
export function person(first: string, last: string): ReturnType<typeof signIn> {
  return signIn(uniqueEmail(first.toLowerCase()), first, last);
}

export const json = (res: Response): Promise<unknown> => res.json();
export const profile = async (as: string): Promise<ReturnType<typeof MeSchema.parse>> =>
  readReply(await request("/api/me", { as }), MeSchema);
export const onboard = async (as: string): Promise<ReturnType<typeof OnboardingSchema.parse>> =>
  readReply(await request("/api/onboarding", { method: "POST", as }), OnboardingSchema);

export async function personalTeam(as: string): Promise<{ id: string }> {
  const { createdTeam } = await onboard(as);
  if (!createdTeam) throw new Error("Expected a new personal team");
  return createdTeam;
}

export async function invite(teamId: string, as: string, email: string): Promise<string> {
  const path = `/api/teams/${teamId}/invitations`;
  const res = await request(path, { method: "POST", as, json: { email } });
  return (await readReply(res, InvitationSchema)).id;
}
