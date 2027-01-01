// Linearization constants and channel weights for relative luminance in sRGB.
const channelMax = 255;
const channelCutoff = 0.04045;
const linearSlope = 12.92;
const offset = 0.055;
const scale = 1.055;
const exponent = 2.4;
const redWeight = 0.2126;
const greenWeight = 0.7152;
const blueWeight = 0.0722;

export const contrastOffset = 0.05;

/** Compute relative luminance from three hexadecimal sRGB channels. */
export function luminance(hex: string): number {
  const channel = (index: number): number => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / channelMax;
    return value <= channelCutoff ? value / linearSlope : ((value + offset) / scale) ** exponent;
  };
  return redWeight * channel(1) + greenWeight * channel(3) + blueWeight * channel(5);
}
