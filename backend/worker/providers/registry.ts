import { listProviders } from "./list-providers";
import type { OAuthProvider } from "./types";

/** The provider with this id, or undefined for a saved credential or an unknown id. */
export function getProvider(id: string): OAuthProvider | undefined {
  return listProviders().find((provider) => provider.id === id);
}
