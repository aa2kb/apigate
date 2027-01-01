import type { z } from "zod";

import { ConnectionRecordSchema, SignInStatusSchema } from "../../schemas";
import { ActivityPageSchema } from "../../schemas-activity";
import { setupEndpoint } from "../../test/endpoint";
import type { Endpoint } from "../../test/endpoint";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { uniqueEmail } from "../../test/unique-email";

export const json = (res: Response): Promise<unknown> => res.json();
export const signInStatus = async (ctx: Endpoint): Promise<z.output<typeof SignInStatusSchema>> =>
  readReply(await request(`${ctx.base}/status`, { as: ctx.owner.as }), SignInStatusSchema);
export const connectionTeam = (): Promise<Endpoint> => setupEndpoint(uniqueEmail("int"));
export const details = async (ctx: Endpoint): Promise<z.output<typeof ConnectionRecordSchema>> =>
  readReply(await request(ctx.base, { as: ctx.owner.as }), ConnectionRecordSchema);
/** Activity of the setup's team, optionally for one integration. */
export async function activity(
  ctx: Endpoint,
  filters = "",
): Promise<z.output<typeof ActivityPageSchema>> {
  const path = `/api/teams/${ctx.team.id}/activity${filters}`;
  return readReply(await request(path, { as: ctx.owner.as }), ActivityPageSchema);
}
