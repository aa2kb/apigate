import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../api/identity";
import { getCipher } from "../lib/cipher";
import { getIdentitySettings } from "../services/identity-rule";
import { checkRule } from "../services/identity-rule/check-rule";
import { saveRule } from "../services/identity-rule/save-rule";
import { listUsers } from "../services/user-profiles";
import { eraseUser } from "../services/user-profiles/erase-user";
import { setRetention } from "../services/user-profiles/set-retention";
import { userDetail } from "../services/user-profiles/user-detail";
import type { AppEnv } from "../types";

export const usersList: RouteHandler<typeof routes.usersList, AppEnv> = async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(
    await listUsers(
      { db: c.var.db, cipher: await getCipher(c.env), teamId: c.var.team.id },
      c.req.valid("query"),
    ),
    200,
  );
};
export const usersGet: RouteHandler<typeof routes.usersGet, AppEnv> = async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(
    await userDetail(
      { db: c.var.db, cipher: await getCipher(c.env), teamId: c.var.team.id },
      c.req.valid("param").profileId,
      c.req.valid("query"),
    ),
    200,
  );
};
export const usersDelete: RouteHandler<typeof routes.usersDelete, AppEnv> = async (c) => {
  await eraseUser(c.var.db, {
    teamId: c.var.team.id,
    actorUserId: c.var.user.id,
    profileId: c.req.valid("param").profileId,
  });
  return c.json({ ok: true as const }, 200);
};
export const usersRetention: RouteHandler<typeof routes.usersRetention, AppEnv> = async (c) => {
  await setRetention(c.var.db, {
    teamId: c.var.team.id,
    actorUserId: c.var.user.id,
    days: c.req.valid("json").days,
  });
  return c.json({ ok: true as const }, 200);
};
export const identityGet: RouteHandler<typeof routes.identityGet, AppEnv> = async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(
    await getIdentitySettings(c.var.db, c.var.team.id, c.req.valid("param").integrationId),
    200,
  );
};
export const identitySet: RouteHandler<typeof routes.identitySet, AppEnv> = async (c) => {
  const { revision, rule } = c.req.valid("json");
  await saveRule(
    c.var.db,
    { teamId: c.var.team.id, endpointId: c.req.valid("param").integrationId },
    { by: c.var.user.id, revision, rule },
  );
  return c.json({ ok: true as const }, 200);
};
export const identityPreview: RouteHandler<typeof routes.identityPreview, AppEnv> = async (c) =>
  c.json(
    await checkRule(
      c.req.valid("json").rule,
      await getIdentitySettings(c.var.db, c.var.team.id, c.req.valid("param").integrationId),
    ),
    200,
  );
