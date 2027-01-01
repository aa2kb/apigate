import { and, eq, sql } from "drizzle-orm";

import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import { identityHints, identityRules, profileFields, userRequests } from "../../db/schema";
import { getCipher } from "../lib/cipher";
import { sha256Hex } from "../lib/hash";
import { parseJson } from "../lib/parse-json";
import { isRouteWord, METHOD_CHOICES } from "../lib/path-groups";
import { labels } from "../schemas-identity";
import type { Field, Mapping } from "../schemas-identity";
import type { Bindings } from "../types";
import { describeField, extract } from "./identity-rule";
import type { Value } from "./identity-rule";
import { verifyClaims } from "./verify-claims";

// A closed vocabulary also bounds the number of counters per rule.
// Never enumerate, send or persist arbitrary incoming property names.
const vocabulary: Record<Field, string[]> = {
  id: ["userId", "user_id", "user.id", "customer.id", "account.userId"],
  firstName: ["firstName", "given_name", "user.firstName"],
  lastName: ["lastName", "family_name", "user.lastName"],
  displayName: ["displayName", "user.displayName"],
  email: ["email", "user.email"],
};
const claimNames: Record<Field, string> = {
  id: "sub",
  firstName: "given_name",
  lastName: "family_name",
  displayName: "name",
  email: "email",
};
const headerNames: Record<Field, string> = {
  id: "x-user-id",
  firstName: "x-user-first-name",
  lastName: "x-user-last-name",
  displayName: "x-user-display-name",
  email: "x-user-email",
};

function mappingsOf(field: Field): Mapping[] {
  return [
    { from: "jwt", path: claimNames[field] },
    { from: "header", path: headerNames[field] },
    ...vocabulary[field].flatMap((path): Mapping[] =>
      path.includes(".")
        ? [{ from: "body", path }]
        : [
            { from: "body", path },
            { from: "query", path },
          ],
    ),
  ];
}

/** Every place where automatic discovery looks for an identity field, in the order it is tried. */
export const candidates: readonly { field: Field; mapping: Mapping }[] = labels.flatMap((field) =>
  mappingsOf(field).map((mapping) => ({ field, mapping })),
);
type Observation = {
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
function route(method: string, path: string) {
  const parts = path.slice(1).split("/").slice(0, 12);
  const safe = parts.map((p) => (!p || isRouteWord(p) ? p : "{id}"));
  return `${METHOD_CHOICES.some((m) => m === method) ? method : "OTHER"} /${safe.join("/")}`;
}
export async function observeIdentity(
  db: Db,
  env: Pick<Bindings, "TOKEN_ENCRYPTION_KEY">,
  o: Observation,
  req: Request,
  buffer: ArrayBuffer | null,
) {
  const { teamId, endpointId, gatewayId, at, requestId, status, ms } = o;
  const row = await db.query.identityRules.findFirst({
    where: and(eq(identityRules.endpointId, endpointId), eq(identityRules.teamId, teamId)),
  });
  if (!row) return;
  const collected = await collectIdentity(env, row, o, req, buffer);
  if (!collected) return;
  const { hints, revision, profile } = collected;
  if (hints.length > 0) {
    const rows = hints.map((path) => ({ endpointId, revision, path, seen: at, count: 1 }));
    await db
      .insert(identityHints)
      .values(rows)
      .onConflictDoUpdate({
        target: [identityHints.endpointId, identityHints.revision, identityHints.path],
        set: {
          count: sql`case when identity_hints.seen < excluded.seen-86400000 then 1 else least(identity_hints.count+1,1000000) end`,
          seen: sql`greatest(identity_hints.seen,excluded.seen)`,
        },
      });
  }
  if (!profile) return;
  const { profileId, records } = profile;
  await transaction(db, (tx) => [
    tx
      .insert(userRequests)
      .values({
        teamId,
        profileId,
        endpointId,
        gatewayId,
        requestId,
        at,
        route: route(req.method, o.path),
        status,
        ms,
      })
      .onConflictDoNothing(),
    tx
      .insert(profileFields)
      .values(records)
      .onConflictDoUpdate({
        target: [
          profileFields.teamId,
          profileFields.profileId,
          profileFields.endpointId,
          profileFields.field,
        ],
        set: {
          source: sql`excluded.source`,
          valueEnc: sql`excluded.value_enc`,
          at: sql`excluded.at`,
        },
        setWhere: sql`excluded.at >= profile_fields.at`,
      }),
  ]);
}

/** Only mapped and encrypted fields plus allowed field names leave the request. */
export async function collectIdentity(
  env: Pick<Bindings, "TOKEN_ENCRYPTION_KEY">,
  row: import("../directory/snapshot").Identity,
  o: Observation,
  req: Request,
  buffer: ArrayBuffer | null,
) {
  const { teamId, endpointId, at } = o;
  const { config: rule, revision } = row;
  const server = rule.server?.keyId === o.keyId ? rule.server : null;
  const jwt = await verifyClaims(req, rule.jwt);
  if ((rule.jwt && !jwt) || (!server && !jwt)) return;
  const query = new URLSearchParams(
    server && req.url.length <= 8192 ? new URL(req.url).search : "",
  );
  let body: unknown;
  if (
    server &&
    buffer &&
    buffer.byteLength <= 65_536 &&
    /^application\/(?:[\w.+-]+\+)?json(?:;|$)/i.test(req.headers.get("content-type") ?? "")
  ) {
    body = parseJson(new TextDecoder().decode(buffer));
  }
  function read(m: Mapping, field: Field) {
    if (
      (m.from !== "jwt" && !server) ||
      (m.from === "header" && m.path.toLowerCase() === rule.jwt?.header.toLowerCase())
    ) {
      return null;
    }
    return extract(m, field, req, query, body, jwt);
  }
  const found = rule.automatic
    ? candidates
        .filter((c) => (rule.jwt ? c.mapping.from === "jwt" : c.mapping.from !== "jwt"))
        .map((c) => read(c.mapping, c.field))
        .filter((v): v is Value => Boolean(v))
    : [];
  if (found.length > 16) return;
  const values: Value[] = [];
  for (const field of labels) {
    const m =
      rule.fields[field] ??
      (rule.automatic && rule.jwt && field === "id"
        ? ({ from: "jwt", path: "sub" } as const)
        : null);
    if (!m) continue;
    if (rule.automatic && found.filter((v) => v.field === field).length > 1) continue;
    const v = read(m, field);
    if (v) values.push(v);
  }
  const id = values.find((v) => v.field === "id");
  const hints = found.map((v) => describeField(v.mapping));
  if (!id) return { revision, hints, profile: null };
  const namespace =
    id.mapping.from === "jwt" ? `JWT · ${rule.jwt!.issuer}` : `Server · ${server!.namespace}`;
  const profileId = `usr_${await sha256Hex(JSON.stringify([teamId, rule.kind, namespace, id.value]))}`;
  const cipher = await getCipher(env);
  const records = await Promise.all(
    values.map(async (v) => ({
      teamId,
      profileId,
      endpointId,
      at,
      field: v.field,
      source: describeField(v.mapping),
      valueEnc: await cipher.encrypt(
        JSON.stringify({ kind: rule.kind, namespace, value: v.value }),
      ),
    })),
  );
  return { revision, hints, profile: { profileId, records, route: route(req.method, o.path) } };
}
