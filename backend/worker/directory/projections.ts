import { defaultGatewayId } from "../lib/default-gateway-id";
import type { Bindings } from "../types";
import { readDirectoryRows } from "./read-directory-rows";
import type { DirectoryRows } from "./read-directory-rows";
import { directoryKey } from "./snapshot";
import type { Credential, Endpoint, Identity, Snapshot, Target } from "./snapshot";

type Projections = {
  records: Map<string, Snapshot>;
  gateways: number;
  addresses: number;
  grants: number;
  endpoints: number;
};

type Addressed = { byId: Map<string, Snapshot>; records: Map<string, Snapshot> };

async function addressSnapshots(
  { hosts, customHosts }: DirectoryRows,
  baseDomain: string,
): Promise<Addressed> {
  const byId = new Map<string, Snapshot>();
  const records = new Map<string, Snapshot>();
  for (const { id, teamId, slug } of hosts) {
    const snapshot: Snapshot = { teamId, gatewayId: id, grants: [], endpoints: [] };
    byId.set(id, snapshot);
    records.set(await directoryKey(`${slug}.${baseDomain}`), snapshot);
    if (id === defaultGatewayId(teamId)) {
      records.set(await directoryKey(`legacy:${teamId}`), snapshot);
    }
  }
  for (const { id, teamId, hostname } of customHosts) {
    const snapshot = id ? byId.get(id) : undefined;
    if (snapshot?.teamId === teamId) records.set(await directoryKey(hostname), snapshot);
  }
  return { byId, records };
}

/** Looks up what belongs to an endpoint, and refuses rows of another team. */
function endpointBuilder({
  credentials,
  tokens,
  rules,
}: DirectoryRows): (target: Target) => Endpoint {
  const credentialsById = new Map(credentials.map((credential) => [credential.id, credential]));
  const tokensById = new Map(tokens.map(({ id, ...token }) => [id, token]));
  const rulesById = new Map(rules.map((rule) => [rule.id, rule]));
  const findCredential = ({ connectionId, teamId }: Target): Credential | null => {
    if (!connectionId) return null;
    const credential = credentialsById.get(connectionId);
    if (credential?.teamId !== teamId) throw new Error("Mismatched credential");
    return credential;
  };
  const findIdentity = ({ id, teamId }: Target): Identity | null => {
    const rule = rulesById.get(id);
    return rule?.teamId === teamId ? { config: rule.config, revision: rule.revision } : null;
  };
  return (target) => {
    const connection = findCredential(target);
    return {
      target,
      connection,
      access: connection ? (tokensById.get(connection.id) ?? null) : null,
      identity: findIdentity(target),
    };
  };
}

/** One snapshot per gateway, under every address it can be called on. */
export async function projections(env: Bindings): Promise<Projections> {
  const rows = await readDirectoryRows(env);
  const { byId, records } = await addressSnapshots(rows, env.GATEWAY_BASE_DOMAIN);
  for (const { gateway, team, ...grant } of rows.keys) {
    const snapshot = byId.get(gateway);
    if (snapshot?.teamId === team) snapshot.grants.push(grant);
  }
  const buildEndpoint = endpointBuilder(rows);
  for (const { gateway, target } of rows.endpoints) {
    const snapshot = byId.get(gateway);
    if (snapshot?.teamId !== target.teamId) throw new Error("Mismatched endpoint assignment");
    snapshot.endpoints.push(buildEndpoint(target));
  }
  return {
    records,
    gateways: rows.hosts.length,
    addresses: records.size,
    grants: rows.keys.length,
    endpoints: rows.endpoints.length,
  };
}
