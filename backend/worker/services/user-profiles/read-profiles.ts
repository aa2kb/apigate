import { z } from "@hono/zod-openapi";

import type { Cipher } from "../../lib/crypto";
import { labels } from "../../schemas-identity";
import type { Field, Profile } from "../../schemas-identity";
import type { ProfileSource } from "./profile-source";
import { readProfileRecords } from "./read-profile-records";
import type { SeenScope, StoredField } from "./read-profile-records";

const fieldContent = z.object({ kind: z.string(), namespace: z.string(), value: z.string() });

type KnownFields = Pick<Profile, Field | "kind" | "namespace" | "sources">;

/** Opens the newest value of each field. The newest opened value also decides the kind and namespace. */
async function openFields(
  cipher: Cipher,
  stored: readonly StoredField[],
  scopes: readonly SeenScope[],
): Promise<KnownFields> {
  const known: KnownFields = {
    sources: [],
    email: "",
    firstName: "",
    lastName: "",
    displayName: "",
    id: "",
    namespace: "",
    kind: "",
  };
  for (const { at, endpointId, field: name, source, valueEnc } of stored) {
    const endpoint = scopes.find((scope) => scope.endpointId === endpointId)?.endpoint;
    const field = labels.find((label) => label === name);
    if (!endpoint || field === undefined) continue;
    if (!known[field]) {
      const content = fieldContent.parse(JSON.parse(await cipher.decrypt(valueEnc)));
      known[field] = content.value;
      known.kind = content.kind;
      known.namespace = content.namespace;
    }
    known.sources.push({ field, endpoint, source, at });
  }
  return known;
}

/** Reads the identified profiles among some ids, in the order of those ids. */
export async function readProfiles(
  { db, cipher, teamId }: ProfileSource,
  ids: readonly string[],
  since: number,
): Promise<readonly Profile[]> {
  if (ids.length === 0) return [];
  const { seen, stored } = await readProfileRecords(db, { teamId, ids, since });
  const profiles: Profile[] = [];
  for (const profileId of ids) {
    const scopes = seen.filter((scope) => scope.profileId === profileId);
    if (scopes.length === 0) continue;
    const own = stored.filter((field) => field.profileId === profileId);
    const known = await openFields(cipher, own, scopes);
    if (!known.id) continue;
    profiles.push({
      profileId,
      first: Math.min(...scopes.map((scope) => scope.first)),
      last: Math.max(...scopes.map((scope) => scope.last)),
      scopes,
      ...known,
    });
  }
  return profiles;
}
