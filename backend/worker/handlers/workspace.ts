import type { RouteConfig, RouteHandler } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import type { Context } from "hono";

import { transaction } from "../../db/client";
import { teamBranding } from "../../db/schema";
import type * as routes from "../api/workspace";
import { apiError } from "../lib/errors";
import { notFound } from "../lib/not-found";
import { randomId } from "../lib/random-id";
import { LogoParams } from "../schemas-workspace";
import { recordAudit } from "../services/audit";
import {
  defaults,
  getBrand,
  logoKey,
  saveBrand,
  theme,
  validateColors,
} from "../services/branding";
import { readLogo } from "../services/logo-files";
import { hasRole } from "../services/roles";
import { sharing } from "../services/sharing";
import type { AppEnv } from "../types";

type Handler<R extends RouteConfig> = RouteHandler<R, AppEnv>;
const view = (c: Context<AppEnv>, row: Parameters<typeof theme>[0]) => ({
  ...theme(row),
  can: { edit: hasRole(c.var.role, "admin") },
});

const audit = (c: Context<AppEnv>, action: string): Promise<void> =>
  recordAudit(c.var.db, {
    teamId: c.var.team.id,
    actorUserId: c.var.user.id,
    action,
    targetId: c.var.team.id,
  });

export const getBranding: Handler<typeof routes.getBranding> = async (c) =>
  c.json(view(c, await getBrand(c.var.db, c.var.team.id)), 200, {
    "Cache-Control": "private, no-store",
  });

export const setBranding: Handler<typeof routes.setBranding> = async (c) => {
  const row = await saveBrand(c.var.db, c.var.team.id, validateColors(c.req.valid("json")));
  await audit(c, "branding.updated");
  return c.json(view(c, row), 200);
};

async function replaceLogo(c: Context<AppEnv>, logoFile: string | null, reset = false) {
  const { db, team } = c.var;
  const patch = reset ? defaults : { logoFile };
  const [old, [row]] = await transaction(db, (tx) => [
    tx
      .select({ file: teamBranding.logoFile })
      .from(teamBranding)
      .where(eq(teamBranding.teamId, team.id)),
    tx
      .insert(teamBranding)
      .values({ teamId: team.id, publicId: randomId(32), ...patch })
      .onConflictDoUpdate({ target: teamBranding.teamId, set: patch })
      .returning(),
  ]).catch(async (error: unknown) => {
    // A failed transaction leaves the old reference in place.
    if (logoFile) await c.env.AVATARS.delete(logoKey(logoFile));
    throw error;
  });
  if (old[0]?.file) c.executionCtx.waitUntil(c.env.AVATARS.delete(logoKey(old[0].file)));
  await audit(
    c,
    reset ? "branding.reset" : logoFile ? "branding.logo_updated" : "branding.logo_removed",
  );
  return c.json(view(c, row), 200);
}

export const uploadLogo: Handler<typeof routes.uploadLogo> = async (c) => {
  const { bytes, ext } = await readLogo(c.req.raw);
  const file = `${randomId(32)}.${ext}`;
  await c.env.AVATARS.put(logoKey(file), bytes);
  return replaceLogo(c, file);
};
export const deleteLogo: Handler<typeof routes.deleteLogo> = (c) => replaceLogo(c, null);
export const resetBranding: Handler<typeof routes.resetBranding> = (c) =>
  replaceLogo(c, null, true);

export const publicBranding: Handler<typeof routes.publicBranding> = async (c) => {
  const row = await c.var.db.query.teamBranding.findFirst({
    where: eq(teamBranding.publicId, c.req.valid("param").brandId),
  });
  if (!row) throw notFound("Theme");
  c.header("Cache-Control", "no-store");
  const result = theme(row);
  return c.json({ ...result, logoUrl: result.publicHeader ? result.logoUrl : null }, 200);
};

export async function logo(c: Context<AppEnv>): Promise<Response> {
  const input = LogoParams.safeParse(c.req.param());
  if (!input.success) return c.json(apiError("not_found", "Logo not found"), 404);
  const { file } = input.data;
  const current = await c.var.db.query.teamBranding.findFirst({
    where: eq(teamBranding.logoFile, file),
    columns: { logoFile: true },
  });
  const object = current && (await c.env.AVATARS.get(logoKey(file)));
  if (!object) throw notFound("Logo");
  const type = file.endsWith(".svg")
    ? "image/svg+xml"
    : file.endsWith(".png")
      ? "image/png"
      : "image/webp";
  return new Response(object.body, {
    headers: {
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
      "Content-Security-Policy":
        "sandbox; default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
      ETag: object.httpEtag,
    },
  });
}

export const resourceSharing: Handler<typeof routes.resourceSharing> = async (c) => {
  c.header("Cache-Control", "private, no-store");
  return c.json(await sharing(c.var.db, c.var.team, c.req.valid("query")), 200);
};
