import { expect } from "vitest";

import { IntegrationSchema } from "../schemas";
import { createKey } from "../test/endpoint";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import type { CustomEndpoint } from "./custom-endpoint";
import { endpoint } from "./custom-endpoint";

export const dest = { apiBaseUrl: "https://api.acme.test/v1" };

type Attached = {
  integration: ReturnType<typeof IntegrationSchema.parse>;
  router: string;
  as: string;
};
export type CredentialTeam = CustomEndpoint & {
  create: (payload: Record<string, unknown>) => Promise<Response>;
  attach: (id: string, extra?: Record<string, unknown>) => Promise<Attached>;
};
/** A team with a connection owner and the ability to attach credentials to new endpoints. */
export async function credentialTeam(): Promise<CredentialTeam> {
  const ctx = await endpoint();
  const createConnection = async (payload: Record<string, unknown>): Promise<Response> =>
    request(`/api/teams/${ctx.team.id}/connections`, {
      method: "POST",
      as: ctx.owner.as,
      json: payload,
    });
  const attach = async (
    connectionId: string,
    extra: Record<string, unknown> = {},
  ): Promise<Attached> => {
    const res = await request(`/api/teams/${ctx.team.id}/integrations`, {
      method: "POST",
      as: ctx.owner.as,
      json: { upstreamUrl: dest.apiBaseUrl, connectionId, ...extra },
    });
    expect(res.status).toBe(201);
    const integration = await readReply(res, IntegrationSchema);
    const { key } = await createKey(ctx, integration.id);
    return {
      integration,
      router: `/${ctx.team.id}/${integration.id}/api/router`,
      as: `Bearer ${key}`,
    };
  };
  return { ...ctx, create: createConnection, attach };
}
