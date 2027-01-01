import { expect, it } from "vitest";

import { query } from "../../test/postgres";

it("links the default gateway to an endpoint, scoped key and primary domain in Postgres", async () => {
  await query(
    "INSERT INTO users(id,email,created_at,updated_at) VALUES ('u','owner@example.test',now(),now())",
  );
  await query(
    "INSERT INTO teams(id,name,slug,created_by,created_at,updated_at) VALUES ('tm_original','My team','partner','u',1,1)",
  );
  await query(`INSERT INTO integrations(id,team_id,provider,name,status,created_by,created_at,updated_at)
    VALUES ('i','tm_original','test','Orders','connected','u',1,1)`);
  await query(`INSERT INTO gateway_keys(id,team_id,name,prefix,key_hash,integration_id,expires_at,created_by,created_at)
    VALUES ('k','tm_original','client','fixture','hash','i',123456,'u',1)`);
  await query(`INSERT INTO team_domains(id,team_id,hostname,status,is_primary,created_at,updated_at)
    VALUES ('d','tm_original','api.example.test','active',true,1,1)`);
  expect(
    await query(`SELECT g.id, g.slug, e.endpoint_id, a.key_id, k.integration_id, k.expires_at::int,
      k.key_hash, d.hostname, d.status, d.is_primary
    FROM gateways g JOIN gateway_endpoints e ON e.gateway_id=g.id
    JOIN gateway_access a ON a.gateway_id=g.id JOIN gateway_keys k ON k.id=a.key_id
    JOIN team_domains d ON d.gateway_id=g.id WHERE g.team_id='tm_original'`),
  ).toEqual({
    id: "gw_original",
    slug: "partner",
    endpoint_id: "i",
    key_id: "k",
    integration_id: "i",
    expires_at: 123_456,
    key_hash: "hash",
    hostname: "api.example.test",
    status: "active",
    is_primary: true,
  });
  await query("UPDATE teams SET slug='updated' WHERE id='tm_original'");
  expect(await query("SELECT slug FROM gateways WHERE id='gw_original'")).toEqual({
    slug: "updated",
  });
});
