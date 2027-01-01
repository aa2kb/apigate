import { sql } from "drizzle-orm";
import { expect, it } from "vitest";

import { createDb } from "../../db/client";
import * as schema from "../../db/schema";
import { databaseSnapshot } from "../test/database-snapshot";
import { pausedBindings } from "../test/paused-service";

it("refuses mutating SQL even when issued through a read handler", async () => {
  const guarded = createDb(pausedBindings());
  const before = await databaseSnapshot();
  for (const text of [
    "insert into gateway_receipts(id,received) values ('unsafe',1)",
    "update users set email='write@example.com'",
    "delete from gateway_receipts",
    "create table unexpected(id int)",
    "drop table gateway_receipts",
    "alter table users add column unwanted text",
    "select 1; delete from users",
    "with rows as (select 1) delete from users",
  ]) {
    await expect(guarded.execute(sql.raw(text))).rejects.toThrow();
  }

  await expect(guarded.transaction(async (tx) => tx.delete(schema.users))).rejects.toThrow();
  const check = await guarded.execute(sql`select current_setting('transaction_read_only') as mode`);
  expect(check.rows[0]!.mode).toBe("on");
  expect(await databaseSnapshot()).toEqual(before);
});
