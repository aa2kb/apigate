type Artwork = { tile: string; gate: string; wordmark: string };

/** Check the paths used by the two banner themes before rendering either file. */
export function readBrand(source: string): Artwork {
  const value: unknown = JSON.parse(source);
  if (typeof value !== "object" || value === null) throw new TypeError("Invalid artwork");
  if (!("tile" in value) || typeof value.tile !== "string") throw new TypeError("Invalid tile");
  if (!("gate" in value) || typeof value.gate !== "string") throw new TypeError("Invalid gate");
  if (!("wordmark" in value) || typeof value.wordmark !== "string") {
    throw new TypeError("Invalid wordmark");
  }
  return { tile: value.tile, gate: value.gate, wordmark: value.wordmark };
}
