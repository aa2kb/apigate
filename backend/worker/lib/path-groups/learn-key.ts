/** Positions the gateway learned from traffic: keys built by `learnKey`. */
export type Learned = ReadonlySet<string>;

/** Names one position of a route, whatever value it holds there. */
export function learnKey(shaped: string[], position: number): string {
  const route = shaped.map((segment, index) => (index === position ? "*" : segment)).join("/");
  return `${shaped.length}|${position}|${route}`;
}
