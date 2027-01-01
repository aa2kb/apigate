import type { RouteHandler } from "@hono/zod-openapi";

import { getCipher } from "../lib/cipher";
import type * as routes from "../routes";
import { saveRule, settings, validate } from "../services/identity-rule";
import { erase, listUsers, userDetail, setRetention } from "../services/user-profiles";
import type { AppEnv } from "../types";

export const usersList: RouteHandler<typeof routes.usersList, AppEnv> = async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(
    await listUsers(c.var.db, await getCipher(c.env), c.var.team.id, c.req.valid("query")),
    200,
  );
};
export const usersGet: RouteHandler<typeof routes.usersGet, AppEnv> = async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(
    await userDetail(
      c.var.db,
      await getCipher(c.env),
      c.var.team.id,
      c.req.valid("param").profileId,
      c.req.valid("query"),
    ),
    200,
  );
};
export const usersDelete: RouteHandler<typeof routes.usersDelete, AppEnv> = async (c) => {
  await erase(c.var.db, c.var.team.id, c.var.user.id, c.req.valid("param").profileId);
  return c.json({ ok: true as const }, 200);
};
export const usersRetention: RouteHandler<typeof routes.usersRetention, AppEnv> = async (c) => {
  await setRetention(c.var.db, c.var.team.id, c.var.user.id, c.req.valid("json").days);
  return c.json({ ok: true as const }, 200);
};
export const identityGet: RouteHandler<typeof routes.identityGet, AppEnv> = async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(await settings(c.var.db, c.var.team.id, c.req.valid("param").integrationId), 200);
};
export const identitySet: RouteHandler<typeof routes.identitySet, AppEnv> = async (c) => {
  const { revision, rule } = c.req.valid("json");
  await saveRule(
    c.var.db,
    c.var.team.id,
    c.req.valid("param").integrationId,
    c.var.user.id,
    revision,
    rule,
  );
  return c.json({ ok: true as const }, 200);
};
export const identityPreview: RouteHandler<typeof routes.identityPreview, AppEnv> = async (c) =>
  c.json(
    await validate(
      c.req.valid("json").rule,
      await settings(c.var.db, c.var.team.id, c.req.valid("param").integrationId),
    ),
    200,
  );
