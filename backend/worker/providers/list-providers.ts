import { genericOAuth2Provider } from "./oauth2";
import type { OAuthProvider } from "./types";

/** All providers. To add an API with special handling, add one file and list it here. */
const PROVIDERS: readonly OAuthProvider[] = [genericOAuth2Provider];

/** Every kind of connection that someone signs in to. */
export function listProviders(): readonly OAuthProvider[] {
  return PROVIDERS;
}
