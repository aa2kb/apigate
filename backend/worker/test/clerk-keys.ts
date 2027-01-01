import { env } from "cloudflare:workers";
import { z } from "zod";

const keys = z.object({ TEST_CLERK_PRIVATE_KEY: z.string(), CLERK_JWT_KEY: z.string() });
/** Read both PEM test bindings supplied by the Worker test configuration. */
export function clerkKeys(): z.output<typeof keys> {
  return keys.parse(env);
}
