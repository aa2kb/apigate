import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";

import { createDb, transaction } from "../../../db/client";
import { pingDb } from "../../../db/ping";
import { gatewayReceipts } from "../../../db/schema";

it("checks the live database and rolls a failed transaction back in full", async () => {
  const db = createDb(env);
  expect(await pingDb(db)).toBe(true);
  const receipt = { id: "rollbacktest", received: Date.now() };
  await expect(
    transaction(db, (tx) => [
      tx.insert(gatewayReceipts).values(receipt),
      tx.insert(gatewayReceipts).values(receipt),
    ]),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  expect(await db.select().from(gatewayReceipts).where(eq(gatewayReceipts.id, receipt.id))).toEqual(
    [],
  );
  await db.insert(gatewayReceipts).values(receipt);
  expect(await db.select().from(gatewayReceipts).where(eq(gatewayReceipts.id, receipt.id))).toEqual(
    [receipt],
  );
});
