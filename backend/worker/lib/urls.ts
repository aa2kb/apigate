import { publicOrigin } from "./public-origin";

/** Origin of the web app (sign-in links and the return after Connect); the public URL when none is set. */
export function appOrigin(env: { PUBLIC_URL: string; APP_URL?: string }): string {
  const appUrl = env.APP_URL ?? "";
  return publicOrigin(appUrl === "" ? env.PUBLIC_URL : appUrl);
}

export { callbackUrl } from "./callback-url";
export { hostRouterUrl } from "./host-router-url";
export { routerUrl } from "./router-url";
export { hostOrigin } from "./host-origin";
