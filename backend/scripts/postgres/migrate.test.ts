import { expect, it } from "vitest";

import { migrateDatabase } from "./migrate.ts";

it("refuses an unintended database, indirect port or unverified peer before connecting", async () => {
  for (const url of [
    "postgres://user@db.example/other?sslmode=verify-full",
    "postgres://user@db.example:6432/target?sslmode=verify-full",
    "postgres://user@db.example/target",
    "postgres://user@db.example/target?sslmode=require",
    "postgres://user@db.example/target?sslmode=verify-full&sslmode=disable",
    "postgres://user@localhost/target?sslmode=verify-full",
  ]) {
    await expect(migrateDatabase(url, "target")).rejects.toMatchObject({ code: "MIGRATION_URL" });
  }
});
