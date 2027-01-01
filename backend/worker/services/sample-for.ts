import type { Direction } from "../lib/transform";

const SAMPLES: Record<Direction, { headers: Record<string, string>; body: string }> = {
  request: {
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Gateway-Key": "sgw_example",
      "X-Region": "eu-west",
      "X-Internal-Debug": "1",
    },
    body: JSON.stringify({ region: "eu-west", tags: ["inventory"], metadata: {} }),
  },
  response: {
    headers: { "Content-Type": "application/json", "X-Origin-Debug": "trace-17" },
    body: JSON.stringify({ status: "available", tags: ["stock"], metadata: {} }),
  },
};

/** Choose default input for request or response rule previews. */
export function sampleFor(direction: Direction): { headers: Record<string, string>; body: string } {
  return SAMPLES[direction];
}
