/** Fixed words that are never treated as IDs, so `search` stays apart from `8841`. */
const ROUTE_WORDS: ReadonlySet<string> = new Set(
  (
    "me self current latest recent popular trending featured new top all any none search find query preview export import " +
    "download upload health healthz ready status ping version metrics stats summary overview list count total public private " +
    "login logout signin signup register auth token refresh callback webhook webhooks settings profile account admin " +
    "create update delete edit view show index home about help docs api v1 v2 v3 users user orders order items item " +
    "products product events event reports report daily weekly monthly yearly today yesterday"
  ).split(" "),
);

/** True for a fixed word, such as `search`, in any case. */
export function isRouteWord(segment: string): boolean {
  return ROUTE_WORDS.has(segment.toLowerCase());
}
