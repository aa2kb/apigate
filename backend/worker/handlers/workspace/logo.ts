import { eq } from "drizzle-orm";
import type { Context } from "hono";

import { teamBranding } from "../../../db/schema";
import { apiError } from "../../lib/errors";
import { notFound } from "../../lib/not-found";
import { LogoParams } from "../../schemas-workspace";
import { logoKey } from "../../services/branding";
import type { AppEnv } from "../../types";

/** Serve only the team’s current logo with a sandboxed content policy. */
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
  const type = logoContentType(file);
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

function logoContentType(file: string): string {
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".png")) return "image/png";
  return "image/webp";
}
