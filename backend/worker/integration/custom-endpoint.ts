import { connectedEndpoint, createKey } from "../test/endpoint";
import { request } from "../test/request";
import { uniqueEmail } from "../test/unique-email";

export type CustomEndpoint = Awaited<ReturnType<typeof connectedEndpoint>> & {
  router: string;
  as: string;
  save: (transform: unknown) => Promise<Response>;
};
/** Connect an endpoint and expose the owner's transform update request. */
export async function endpoint(): Promise<CustomEndpoint> {
  const ctx = await connectedEndpoint(uniqueEmail("custom"));
  const { key } = await createKey(ctx, ctx.integration.id);
  const router = `/${ctx.team.id}/${ctx.integration.id}/api/router`;
  const saveTransform = async (transform: unknown): Promise<Response> =>
    request(ctx.ebase, { method: "PATCH", as: ctx.owner.as, json: { transform } });
  return { ...ctx, router, as: `Bearer ${key}`, save: saveTransform };
}
