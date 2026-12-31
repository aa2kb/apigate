import { database } from "../../db/client";
import { z } from "zod";
import { getCipher } from "../lib/cipher";
import { labels } from "../schemas-identity";
import type { Bindings } from "../types";
import type { collectIdentity } from "../services/identity";

export type Activity = {
  teamId: string; endpointId: string; gatewayId: string; keyId: string; connectionId: string | null;
  at: number; status: number; ms: number; identity?: Awaited<ReturnType<typeof collectIdentity>>;
};
export type GatewayEvent = { kind: "activity"; id: string; data: string };
const activity = z.strictObject({
  teamId: z.string().regex(/^tm_[a-z0-9]{16}$/), endpointId: z.string().regex(/^in_[a-z0-9]{16}$/),
  gatewayId: z.string().regex(/^gw_[a-z0-9]{16}$/), keyId: z.string().regex(/^gk_[a-z0-9]{16}$/),
  connectionId: z.string().regex(/^(cn|in)_[a-z0-9]{16}$/).nullable(),
  at: z.int().positive(), ms: z.int().nonnegative(), status: z.int().min(100).max(599),
  identity: z.strictObject({
    revision: z.int().nonnegative(), hints: z.array(z.string().max(200)).max(16),
    profile: z.strictObject({
      profileId: z.string().regex(/^usr_[a-f0-9]{64}$/), route: z.string().max(1024),
      records: z.array(z.object({ field: z.enum(labels), source: z.string().max(200), valueEnc: z.string().max(4096) })).max(5),
    }).nullable(),
  }).optional(),
});

// No raw path, key material, request headers, tokens or bodies in the schema.
// Use a purpose tag inside authenticated encryption to bind data to the event id.
export async function eventFor(env: Bindings, id: string, input: Activity): Promise<GatewayEvent> {
  const safe = activity.parse(input);
  const data = await (await getCipher(env)).encrypt(JSON.stringify(["activity-v1", id, safe]));
  return { kind: "activity", id, data };
}

export async function applyEvent(env: Bindings, event: GatewayEvent) {
  if (event.kind !== "activity" || !/^[a-z0-9]{12}$/.test(event.id) || typeof event.data !== "string" || event.data.length > 32000)
    throw Error("Unexpected event");
  const [purpose, id, input] = JSON.parse(await (await getCipher(env)).decrypt(event.data));
  if (purpose !== "activity-v1" || id !== event.id) throw Error("Mismatched gateway event");
  const { teamId, endpointId, gatewayId, keyId, connectionId, at, identity, ms, status } = activity.parse(input);
  if (at < Date.now() - 30 * 86_400_000 || at > Date.now() + 60_000) throw Error("Invalid event time");

  // D1 commits the effects and receipt in one transaction. Every statement
  // tests the same id. A concurrent retry sees all effects or none.
  const db = database(env);
  const sql = (text: string, ...args: unknown[]) =>
    db.prepare(text + " AND NOT EXISTS (SELECT 1 FROM gateway_receipts WHERE id=?)").bind(...args, id);
  const touch = (table: string, row: string) => sql(
    "UPDATE " + table + " SET last_used_at=? WHERE team_id=? AND id=? AND (last_used_at IS NULL OR last_used_at<?)", at, teamId, row, at);
  const batch = [touch("gateway_keys", keyId), touch("integrations", endpointId)];
  if (connectionId) batch.push(touch("connections", connectionId));
  if (identity) {
    const valid = `EXISTS (SELECT 1 FROM identity_rules r JOIN integrations i ON i.id=r.endpoint_id
      WHERE r.team_id=? AND i.team_id=r.team_id AND r.endpoint_id=? AND r.revision=? AND i.log_requests=1)
      AND NOT EXISTS (SELECT 1 FROM gateway_receipts WHERE id=?)`;
    const guard = [teamId, endpointId, identity.revision, id];
    if (identity.hints.length) batch.push(db.prepare(`
      INSERT INTO identity_hints(endpoint_id,revision,path,count,seen)
      SELECT ?,?,value,1,? FROM json_each(?) WHERE ${valid}
      ON CONFLICT(endpoint_id,revision,path) DO UPDATE SET count=CASE WHEN seen < excluded.seen-86400000
      THEN 1 ELSE min(count+1,1000000) END,seen=max(seen,excluded.seen)`)
      .bind(endpointId, identity.revision, at, JSON.stringify(identity.hints), ...guard));
    const profile = identity.profile;
    if (profile) {
      batch.push(db.prepare(`INSERT INTO user_requests(team_id,profile_id,request_id,endpoint_id,gateway_id,at,route,status,ms)
        SELECT ?,?,?,?,?,?,?,?,? WHERE ${valid} ON CONFLICT(request_id) DO NOTHING`)
        .bind(teamId, profile.profileId, id, endpointId, gatewayId, at, profile.route, status, ms, ...guard));
      batch.push(db.prepare(`INSERT INTO profile_fields(team_id,profile_id,endpoint_id,field,source,value_enc,at)
        SELECT ?,?,?,json_extract(value,'$.field'),json_extract(value,'$.source'),json_extract(value,'$.valueEnc'),?
        FROM json_each(?) WHERE ${valid}
        ON CONFLICT(team_id,profile_id,endpoint_id,field) DO UPDATE SET source=excluded.source,
        value_enc=excluded.value_enc,at=excluded.at WHERE excluded.at>=profile_fields.at`)
        .bind(teamId, profile.profileId, endpointId, at, JSON.stringify(profile.records), ...guard));
    }
  }
  batch.push(db.prepare("INSERT INTO gateway_receipts(id,received) VALUES (?,?) ON CONFLICT(id) DO NOTHING").bind(id,Date.now()));
  await db.batch(batch);
}
