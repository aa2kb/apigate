import { hostOf } from "../lib/host-of";
import { appOrigin } from "../lib/urls";
import type { Bindings } from "../types";

/** True for our own hosts: the public URL host, its www and the web app's host. */
export function isAppHost(host: string, env: Pick<Bindings, "PUBLIC_URL" | "APP_URL">): boolean {
  const apex = hostOf(env.PUBLIC_URL);
  return host === apex || host === `www.${apex}` || host === hostOf(appOrigin(env));
}
