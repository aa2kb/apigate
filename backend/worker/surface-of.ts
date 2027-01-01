import { hostOf } from "./lib/host-of";

/** Which host a request reached: the separate app host, the public host beside it, or one host serving both. */
export type Surface = "app" | "public" | "single";

export type HostEnv = { PUBLIC_URL?: string; APP_URL?: string };

/** The surface of a host. Without APP_URL (or with APP_URL on the public host) there is a single host. */
export function surfaceOf(host: string, env: HostEnv): Surface {
  if (!env.APP_URL || !env.PUBLIC_URL) return "single";
  const app = hostOf(env.APP_URL);
  if (app === hostOf(env.PUBLIC_URL)) return "single";
  return host.toLowerCase() === app ? "app" : "public";
}
