import type { Surface } from "./surface-of";

const CONNECT_DONE_PATH = "/connect/done";
const SIGN_IN_PATH = "/sign-in";

/** The console's page trees: the app's own routes (welcome, teams) plus sign-in and the end of Connect. */
const CONSOLE_PATHS = ["/welcome", "/teams", SIGN_IN_PATH, CONNECT_DONE_PATH];

/** True for a console page on that surface: the app root (app host only), /welcome, /teams, /sign-in, /connect/done and below them. */
export function isConsolePath(pathname: string, surface: Surface = "single"): boolean {
  if (surface === "public") return false;
  if (surface === "app" && pathname === "/") return true;
  return CONSOLE_PATHS.some((base) => pathname === base || pathname.startsWith(`${base}/`));
}
