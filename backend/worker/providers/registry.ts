import { genericOAuth2Provider } from "./oauth2";
import type { OAuthProvider } from "./types";

/** All providers. To add an API with special handling, add one file and list it here. */
const PROVIDERS: OAuthProvider[] = [genericOAuth2Provider];

export function listProviders(): OAuthProvider[] {
  return PROVIDERS;
}

export function getProvider(id: string): OAuthProvider | undefined {
  return PROVIDERS.find((p) => p.id === id);
}
