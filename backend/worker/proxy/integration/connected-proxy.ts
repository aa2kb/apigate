import { TeamDomainsSchema } from "../../schemas-domains";
import { connectedEndpoint, createKey } from "../../test/endpoint";
import type { TestProvider } from "../../test/fake-provider";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { uniqueEmail } from "../../test/unique-email";

type ProxyEndpoint = Awaited<ReturnType<typeof connectedEndpoint>> & {
  key: string;
  host: string;
  router: string;
  legacy: string;
};
/** Connect the provider and get both the team and legacy routing paths. */
export async function connected(upstream: TestProvider): Promise<ProxyEndpoint> {
  const ctx = await connectedEndpoint(uniqueEmail("proxy"));
  const { key } = await createKey(ctx, ctx.integration.id);
  const domains = await request(`/api/teams/${ctx.team.id}/domains`, { as: ctx.owner.as });
  const { slug } = await readReply(domains, TeamDomainsSchema);
  upstream.state.calls.length = 0;
  return {
    ...ctx,
    key,
    host: `${slug}.localhost`,
    router: `/${ctx.integration.id}/api/router`,
    legacy: `/${ctx.team.id}/${ctx.integration.id}/api/router`,
  };
}
