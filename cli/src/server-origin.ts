import { CliError } from "./cli-error.ts";

const LOOPBACK: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parseUrl(value: string): URL {
  try {
    return new URL(value);
  } catch (error) {
    throw new CliError("Invalid server origin.", { cause: error });
  }
}

function isSafe(url: URL): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
}

function isBareOrigin(url: URL): boolean {
  const extras = [url.username, url.password, url.search, url.hash];
  return url.pathname === "/" && extras.every((part) => part === "");
}

/** Checks a server address before anything is sent to it, and returns its origin. */
export function serverOrigin(value: string): string {
  const url = parseUrl(value);
  if (!isSafe(url) || !isBareOrigin(url)) {
    throw new CliError(
      "Use an HTTPS origin without credentials, a path, query or fragment. HTTP is allowed only on loopback.",
    );
  }
  return url.origin;
}
