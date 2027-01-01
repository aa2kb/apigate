import type { teamBranding } from "../../../db/schema";

export const stock = {
  customColors: false,
  accentColor: "#2563eb",
  headerBackground: "#171717",
  headerText: "#ffffff",
};

export const defaults = { publicHeader: false, ...stock, logoFile: null };

export type Brand = typeof teamBranding.$inferSelect;
