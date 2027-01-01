import { luminance, contrastOffset } from "./luminance";

const textCrossover = 0.0525;

/** Choose whichever of white and black gives the larger contrast ratio. */
export const accentText = (hex: string): "#000000" | "#ffffff" =>
  luminance(hex) + contrastOffset >= Math.sqrt(textCrossover) ? "#000000" : "#ffffff";
