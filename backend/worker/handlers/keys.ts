import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../api/gateways";
import { getCipher } from "../lib/cipher";
import { recordAudit } from "../services/audit";
import * as keys from "../services/gateway-keys";
import type { AppEnv } from "../types";

export const listKeys: RouteHandler<typeof routes.listKeys, AppEnv> = async (c) =>
  c.json((await keys.listGatewayKeys(c.var.db, c.var.team.id)).map(keys.toKeyDto), 200);

export const createKey: RouteHandler<typeof routes.createKey, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const { key, record } = await keys.createGatewayKey(
    db,
    {
      teamId: team.id,
      name: input.name,
      integrationId: input.integrationId,
      expiresAt: input.expiresAt,
      createdBy: user.id,
    },
    await getCipher(c.env),
  );
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "key.created",
    integrationId: record.integrationId,
    targetId: record.id,
    metadata: { name: record.name },
  });
  return c.json({ key, record: keys.toKeyDto(record) }, 201);
};

export const revealKey: RouteHandler<typeof routes.revealKey, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { keyId } = c.req.valid("param");
  const key = await keys.revealGatewayKey(db, team.id, keyId, await getCipher(c.env));
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "key.copied",
    targetId: keyId,
  });
  return c.json({ key }, 200);
};

export const deleteKey: RouteHandler<typeof routes.deleteKey, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { keyId } = c.req.valid("param");
  const row = await keys.deleteGatewayKey(db, team.id, keyId);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "key.deleted",
    integrationId: row.integrationId,
    targetId: keyId,
    metadata: { name: row.name },
  });
  return c.json({ ok: true as const }, 200);
};
