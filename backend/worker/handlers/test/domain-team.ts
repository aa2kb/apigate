import { expect } from "vitest";
import type { z } from "zod";

import { ConnectionRecordSchema } from "../../schemas";
import type { IntegrationSchema } from "../../schemas";
import { CustomDomainSchema, TeamDomainsSchema } from "../../schemas-domains";
import { addEndpoint, connect, createKey, fill } from "../../test/endpoint";
import type { Endpoint } from "../../test/endpoint";
import { readReply } from "../../test/read-reply";
import { replyShapes } from "../../test/reply-shapes";
import { request } from "../../test/request";
import { signIn } from "../../test/sign-in";
import { uniqueEmail } from "../../test/unique-email";

type DomainTeam = Pick<Endpoint, "owner" | "team" | "base"> & {
  view: () => Promise<z.output<typeof TeamDomainsSchema>>;
  addDomain: (hostname: string) => Promise<z.output<typeof CustomDomainSchema>>;
};
type ConnectedTeam = DomainTeam &
  Pick<Endpoint, "connection"> & {
    integration: z.output<typeof IntegrationSchema>;
    ibase: string;
    key: string;
  };
/** Owner with a team. */
export async function domainTeam(): Promise<DomainTeam> {
  const owner = await signIn(uniqueEmail("dom"), "Dana", "Domains");
  const { createdTeam: team } = await readReply(
    await request("/api/onboarding", { method: "POST", as: owner.as }),
    replyShapes.onboarding,
  );
  const base = `/api/teams/${team.id}/domains`;
  const view = async (): Promise<z.output<typeof TeamDomainsSchema>> =>
    readReply(await request(base, { as: owner.as }), TeamDomainsSchema);
  async function addDomain(hostname: string): Promise<z.output<typeof CustomDomainSchema>> {
    const reply = await request(base, { method: "POST", as: owner.as, json: { hostname } });
    expect(reply.status).toBe(201);
    return readReply(reply, CustomDomainSchema);
  }
  return { owner, team, base, view, addDomain };
}

/** Team with a connected integration and a gateway key. */
export async function connectedTeam(): Promise<ConnectedTeam> {
  const ctx = await domainTeam();
  const connection = await readReply(
    await request(`/api/teams/${ctx.team.id}/connections`, {
      method: "POST",
      as: ctx.owner.as,
      json: { name: "Acme" },
    }),
    ConnectionRecordSchema,
  );
  const base = `/api/teams/${ctx.team.id}/connections/${connection.id}`;
  const fixture = { ...ctx, base, connection };
  await fill(fixture);
  await connect(fixture);
  const { integration, ebase: ibase } = await addEndpoint(fixture);
  const { key } = await createKey(fixture);
  return { ...ctx, connection, integration, ibase, key };
}
