import { and, eq } from "drizzle-orm";
import type { z } from "zod";

import type { Db } from "../../db/client";
import { connections, teamBranding } from "../../db/schema";
import { badRequest } from "../lib/errors";
import { randomId } from "../lib/ids";
import type { ThemeInput } from "../schemas-workspace";

export const stock = {
  customColors: false,
  accentColor: "#2563eb",
  headerBackground: "#171717",
  headerText: "#ffffff",
};
export const defaults = { publicHeader: false, ...stock, logoFile: null };
type Brand = typeof teamBranding.$inferSelect;

function luminance(hex: string): number {
  const channel = (i: number): number => {
    const n = parseInt(hex.slice(i, i + 2), 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Choose whichever of white and black gives the larger contrast ratio. */
export const accentText = (hex: string): "#000000" | "#ffffff" =>
  luminance(hex) + 0.05 >= Math.sqrt(0.0525) ? "#000000" : "#ffffff";

export function validateColors(input: z.infer<typeof ThemeInput>) {
  const a = luminance(input.headerBackground);
  const b = luminance(input.headerText);
  if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 4.5) {
    throw badRequest("Header text needs at least 4.5:1 contrast.");
  }
  if (input.customColors === false) return { publicHeader: input.publicHeader, ...stock };
  return {
    publicHeader: input.publicHeader,
    customColors: true,
    accentColor: input.accentColor.toLowerCase(),
    headerBackground: input.headerBackground.toLowerCase(),
    headerText: input.headerText.toLowerCase(),
  };
}

export function theme(row?: Brand) {
  const { publicHeader, customColors, accentColor, headerBackground, headerText, logoFile } =
    row ?? defaults;
  return {
    publicHeader,
    customColors,
    accentColor,
    headerBackground,
    headerText,
    logoUrl: logoFile ? `/api/logos/${logoFile}` : null,
  };
}

export function getBrand(db: Db, teamId: string) {
  return db.query.teamBranding.findFirst({ where: eq(teamBranding.teamId, teamId) });
}

/** Changes only supplied fields so concurrent logo and palette updates compose. */
export async function saveBrand(
  db: Db,
  teamId: string,
  patch: Partial<Omit<Brand, "teamId" | "publicId">>,
) {
  const [row] = await db
    .insert(teamBranding)
    .values({ teamId, publicId: randomId(32), ...patch })
    .onConflictDoUpdate({ target: teamBranding.teamId, set: patch })
    .returning();
  return row;
}

export async function callbackBrand(
  db: Db,
  teamId: string,
  connectionId: string,
): Promise<string | undefined> {
  const [row] = await db
    .select({ id: teamBranding.publicId })
    .from(teamBranding)
    .innerJoin(connections, eq(connections.teamId, teamBranding.teamId))
    .where(and(eq(teamBranding.teamId, teamId), eq(connections.id, connectionId)));
  return row?.id;
}

export function brandedLink(link: string, publicId?: string): string {
  if (!publicId) return link;
  const url = new URL(link);
  url.searchParams.set("brand", publicId);
  return url.href;
}

export const logoKey = (file: string): string => `logos/${file}`;
