import type { MiddlewareHandler } from "hono";
import { timing } from "hono/timing";

import type { TeamRole } from "../../db/schema";
import { sessionAuth } from "../docs/security";
import { signedIn } from "../middleware/signed-in";
import { teamAccess } from "../middleware/team-access";
import type { AppEnv } from "../types";

/** Attach session security and its middleware, measuring the full request on timed routes. */
export function access(
  level: TeamRole | "user",
  measure?: "timed",
): {
  middleware: MiddlewareHandler<AppEnv>[];
  security: typeof sessionAuth;
} {
  const middleware: MiddlewareHandler<AppEnv>[] = measure === "timed" ? [timing()] : [];
  middleware.push(signedIn());
  if (level !== "user") middleware.push(teamAccess(level));
  return { middleware, security: sessionAuth };
}
