import type { z } from "zod";

import { badRequest } from "../../lib/errors";
import type { ThemeInput, PublicTheme } from "../../schemas-workspace";
import { luminance, contrastOffset } from "./luminance";
import { stock } from "./palette";

const minimumContrast = 4.5;

/** Require legible header text and normalize the selected palette for storage. */
export function validateColors(
  input: z.infer<typeof ThemeInput>,
): Omit<z.output<typeof PublicTheme>, "logoUrl"> {
  const background = luminance(input.headerBackground);
  const text = luminance(input.headerText);
  if (
    (Math.max(background, text) + contrastOffset) / (Math.min(background, text) + contrastOffset) <
    minimumContrast
  ) {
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
