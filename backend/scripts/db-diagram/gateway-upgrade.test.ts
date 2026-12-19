import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { expect, it } from "vitest";

const migrations = path.resolve(import.meta.dirname, "../../db/migrations");

it("upgrades a populated team in place and keeps its host, scoped key and primary custom domain", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const apply = (f: string) => db.exec(readFileSync(path.join(migrations, f), "utf8"));
    readdirSync(migrations).filter((f) => f.endsWith(".sql") && f < "0010").sort().forEach(apply);
    db.exec(`
      INSERT INTO users(id,email,created_at,updated_at) VALUES ('u','owner@example.test',1,1);
      INSERT INTO teams(id,name,slug,created_by,created_at,updated_at) VALUES ('tm_original','My team','partner','u',1,1);
      INSERT INTO integrations(id,team_id,provider,name,status,created_by,created_at,updated_at)
        VALUES ('i','tm_original','test','Orders','connected','u',1,1);
      INSERT INTO gateway_keys(id,team_id,name,prefix,key_hash,integration_id,expires_at,created_by,created_at)
        VALUES ('k','tm_original','client','fixture','hash','i',123456,'u',1);
      INSERT INTO team_domains(id,team_id,hostname,status,is_primary,created_at,updated_at)
        VALUES ('d','tm_original','api.example.test','active',1,1,1);
    `);
    apply("0010_safe_rachel_grey.sql");
    expect(db.prepare("SELECT id,slug FROM gateways").all()).toEqual([{id:"gw_original",slug:"partner"}]);
    expect(db.prepare("SELECT * FROM gateway_endpoints").all()).toEqual([{gateway_id:"gw_original",endpoint_id:"i"}]);
    expect(db.prepare("SELECT * FROM gateway_access").all()).toEqual([{gateway_id:"gw_original",key_id:"k"}]);
    expect(db.prepare("SELECT integration_id,expires_at,key_hash FROM gateway_keys").get()).toMatchObject({integration_id:"i",expires_at:123456,key_hash:"hash"});
    expect(db.prepare("SELECT gateway_id,hostname,status,is_primary FROM team_domains").get()).toMatchObject({
      gateway_id:"gw_original",hostname:"api.example.test",status:"active",is_primary:1,
    });
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
