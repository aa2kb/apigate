import { badRequest } from "../../lib/errors";

const ORIGINS_MAX = 20;

/** The origin of an address that has nothing else in it; null for anything with a path, query, user name or other protocol. */
function readOrigin(text: string): string | null {
  const url = URL.parse(text);
  if (!url || !/^https?:$/.test(url.protocol)) return null;
  const hasCredentials = Boolean(url.username || url.password);
  const hasLocation = url.pathname !== "/" || Boolean(url.search || url.hash);
  return hasCredentials || hasLocation ? null : url.origin;
}

/** The browser origins that may call an endpoint, each once. */
export function normalizeOrigins(list: string[]): string[] {
  const origins = new Set<string>();
  for (const text of list.map((raw) => raw.trim()).filter(Boolean)) {
    const origin = readOrigin(text);
    if (origin === null) {
      throw badRequest(
        `"${text}" isn't a browser origin. Use the form https://app.example.com, without a path.`,
      );
    }
    origins.add(origin);
  }
  if (origins.size > ORIGINS_MAX) {
    throw badRequest(`Allow at most ${ORIGINS_MAX} browser origins.`);
  }
  return [...origins];
}
