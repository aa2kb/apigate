import type { Identity } from "../../directory/snapshot";
import { getCipher } from "../../lib/cipher";
import { sha256Hex } from "../../lib/hash";
import type { Field, Rule } from "../../schemas-identity";
import type { Bindings } from "../../types";
import { describeField } from "../identity-rule/describe-field";
import { describeRoute } from "./describe-route";
import type { Value } from "./extract-value";
import { findValues } from "./find-values";
import { openSources } from "./open-sources";
import type { Incoming, TrustedSources } from "./open-sources";

const MOST_OBSERVATIONS = 16;

/** A finished call through the gateway. */
export type Observation = {
  teamId: string;
  endpointId: string;
  gatewayId: string;
  requestId: string;
  keyId: string;
  ms: number;
  status: number;
  at: number;
  path: string;
};

/** The rule of an endpoint with the key that protects what it finds. */
export type IdentityReader = {
  env: Pick<Bindings, "TOKEN_ENCRYPTION_KEY">;
  identity: Identity;
};

type FieldRecord = {
  teamId: string;
  profileId: string;
  endpointId: string;
  at: number;
  field: Field;
  source: string;
  valueEnc: string;
};

/** What one call says about its user: the field names seen and, with a stable ID, the encrypted profile. */
export type CollectedIdentity = {
  revision: number;
  hints: string[];
  profile: { profileId: string; records: FieldRecord[]; route: string } | null;
};

function namespaceOf(id: Value, rule: Rule, server: TrustedSources["server"]): string {
  return id.mapping.from === "jwt"
    ? `JWT · ${rule.jwt?.issuer ?? ""}`
    : `Server · ${server?.namespace ?? ""}`;
}

/** Only mapped and encrypted fields plus allowed field names leave the request. */
export async function collectIdentity(
  { env, identity }: IdentityReader,
  usage: Observation,
  incoming: Incoming,
): Promise<CollectedIdentity | undefined> {
  const { teamId, endpointId, at } = usage;
  const { config: rule, revision } = identity;
  const sources = await openSources(rule, usage.keyId, incoming);
  if (!sources) return undefined;
  const { observed, values } = findValues(rule, sources);
  if (observed.length > MOST_OBSERVATIONS) return undefined;
  const hints = observed.map(({ mapping }) => describeField(mapping));
  const id = values.find(({ field }) => field === "id");
  if (!id) return { revision, hints, profile: null };
  const { kind } = rule;
  const namespace = namespaceOf(id, rule, sources.server);
  const digest = await sha256Hex(JSON.stringify([teamId, kind, namespace, id.value]));
  const profileId = `usr_${digest}`;
  const cipher = await getCipher(env);
  const records = await Promise.all(
    values.map(async ({ field, mapping, value }) => ({
      teamId,
      profileId,
      endpointId,
      at,
      field,
      source: describeField(mapping),
      valueEnc: await cipher.encrypt(JSON.stringify({ kind, namespace, value })),
    })),
  );
  const route = describeRoute(incoming.request.method, usage.path);
  return { revision, hints, profile: { profileId, records, route } };
}
