import { ErrorSchema } from "../../schemas";
import { TeamDomainsSchema } from "../../schemas-domains";
import { connect, fill, setupEndpoint } from "../../test/endpoint";
import type { Endpoint } from "../../test/endpoint";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { uniqueEmail } from "../../test/unique-email";

export const json = (res: Response): Promise<unknown> => res.json();
export const failure = (res: Response): Promise<ReturnType<typeof ErrorSchema.parse>> =>
  readReply(res, ErrorSchema);
export const endpointTeam = (): Promise<Endpoint> => setupEndpoint(uniqueEmail("ep"));

/** A signed-in team with a connected connection. */
export async function connectedTeam(): Promise<Endpoint> {
  const ctx = await endpointTeam();
  await fill(ctx);
  await connect(ctx);
  return ctx;
}

export const bearer = (key: string): { headers: { authorization: string } } => ({
  headers: { authorization: `Bearer ${key}` },
});
export async function hostOf(ctx: Endpoint): Promise<string> {
  const res = await request(`/api/teams/${ctx.team.id}/domains`, { as: ctx.owner.as });
  return `${(await readReply(res, TeamDomainsSchema)).slug}.localhost`;
}
