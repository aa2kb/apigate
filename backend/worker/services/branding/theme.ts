import type { z } from "zod";

import type { PublicTheme } from "../../schemas-workspace";
import type { Brand } from "./palette";
import { defaults } from "./palette";

/** Present the stored brand, falling back to the stock theme. */
export function theme(row?: Brand): z.output<typeof PublicTheme> {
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
