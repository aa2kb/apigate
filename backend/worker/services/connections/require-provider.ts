import { badRequest, conflict } from "../../lib/errors";
import { getProvider } from "../../providers/registry";
import { isStaticProvider } from "../../providers/static";
import type { OAuthProvider } from "../../providers/types";

/** The sign-in provider with this id; refuses saved credentials and unknown ids. */
export function requireProvider(id: string): OAuthProvider {
  if (isStaticProvider(id)) {
    throw conflict(
      "This connection uses a saved credential: there is no sign-in, token or test call.",
    );
  }
  const provider = getProvider(id);
  if (!provider) throw badRequest(`Unknown provider "${id}"`);
  return provider;
}
