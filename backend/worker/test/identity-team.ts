import { env } from "cloudflare:workers";

import { createDb } from "../../db/client";
import { getCipher } from "../lib/cipher";
import type { Directory, Rule } from "../schemas-identity";
import type { EncryptedStore } from "../services/encrypted-store";
import { listUsers } from "../services/user-profiles";
import type { Bindings } from "../types";
import { addEndpoint, createKey, setupEndpoint } from "./endpoint";
import type { Endpoint } from "./endpoint";
import { request } from "./request";

/** The test bindings with the Worker's type. */
export const identityEnv = env as unknown as Bindings;

type Call = { headers?: Record<string, string>; suffix?: string; json?: unknown };

/** A team whose endpoints recognise users, with a key of its server and the calls that tests make. */
export type IdentityTeam = {
  ctx: Endpoint;
  teamId: string;
  base: string;
  as: string;
  endpointId: string;
  key: Awaited<ReturnType<typeof createKey>>;
  /** A rule that trusts the server and maps the ID and the email. */
  rule: Rule & { server: NonNullable<Rule["server"]> };
  source: EncryptedStore & { teamId: string };
  createEndpoint: () => Promise<string>;
  identityUrl: (id: string) => string;
  saveRule: (id: string, rule: Rule, revision?: number) => Promise<Response>;
  callEndpoint: (id: string, call?: Call) => Promise<Response>;
  listTeamUsers: () => Promise<Directory["users"]>;
};

function buildRule(keyId: string): IdentityTeam["rule"] {
  return {
    automatic: false,
    server: { namespace: "crm", keyId, overwritesClientInput: true },
    kind: "person",
    fields: {
      id: { from: "header", path: "X-Subject" },
      email: { from: "query", path: "userEmail" },
    },
  };
}

function callUser(address: string, as: string, call: Call): Promise<Response> {
  const { headers = {}, suffix = "", json } = call;
  const path = `${address}/users/1234${suffix}`;
  if (json === undefined) return request(path, { as, headers });
  const size = new TextEncoder().encode(JSON.stringify(json)).length;
  const sized = { ...headers, "content-length": String(size) };
  return request(path, { as, method: "POST", headers: sized, json });
}

/** Creates a team with one public endpoint and a key for it. */
export async function createIdentityTeam(name: string): Promise<IdentityTeam> {
  const ctx = await setupEndpoint(`${name}@example.com`);
  const teamId = ctx.team.id;
  const base = `/api/teams/${teamId}`;
  const { as } = ctx.owner;
  const createEndpoint = async (): Promise<string> => {
    const { integration } = await addEndpoint(ctx, { connectionId: null });
    return integration.id;
  };
  const endpointId = await createEndpoint();
  const key = await createKey(ctx);
  const source = { db: createDb(env), cipher: await getCipher(identityEnv), teamId };
  const identityUrl = (id: string): string => `${base}/integrations/${id}/identity`;
  return {
    ctx,
    teamId,
    base,
    as,
    endpointId,
    key,
    rule: buildRule(key.record.id),
    source,
    createEndpoint,
    identityUrl,
    saveRule: (id, rule, revision = 0) =>
      request(identityUrl(id), { as, method: "PUT", json: { rule, revision } }),
    callEndpoint: (id, call = {}) =>
      callUser(`/${teamId}/${id}/api/router`, `Bearer ${key.key}`, call),
    listTeamUsers: async () => {
      const { users } = await listUsers(source, {});
      return users;
    },
  };
}
