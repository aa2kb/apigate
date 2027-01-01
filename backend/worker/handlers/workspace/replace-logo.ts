import { eq } from "drizzle-orm";
import type { Context, TypedResponse } from "hono";

import { transaction } from "../../../db/client";
import { teamBranding } from "../../../db/schema";
import { randomId } from "../../lib/random-id";
import { defaults, logoKey } from "../../services/branding";
import type { AppEnv } from "../../types";
import { auditBranding } from "./audit-branding";
import { brandingView } from "./branding-view";

/** Replace the team’s logo reference atomically and remove whichever object is no longer in use. */
export async function replaceLogo(
  c: Context<AppEnv>,
  change:
    | { action: "branding.logo_updated"; file: string }
    | { action: "branding.logo_removed" | "branding.reset"; file: null },
): Promise<Response & TypedResponse<ReturnType<typeof brandingView>, 200, "json">> {
  const { db, team } = c.var;
  const { file: logoFile, action } = change;
  const patch = action === "branding.reset" ? defaults : { logoFile };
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
  await auditBranding(c, action);
  return c.json(brandingView(c, row), 200);
}
