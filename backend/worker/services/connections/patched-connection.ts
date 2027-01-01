import type { Connection } from "../../../db/schema";
import type { Cipher } from "../../lib/crypto";
import { now } from "../../lib/time";
import { isStaticProvider } from "../../providers/static";
import { allowedHostOf } from "./allowed-host";
import type { ConnectionPatch } from "./check-patch";

/** Where the client secret gets sent, and how: every `…Url` setting and the client authentication. */
function secretDestination(provider: string, config: Connection["providerConfig"]): string {
  // A saved API key, token or password goes only to the allowed host.
  if (isStaticProvider(provider)) return JSON.stringify([allowedHostOf(config)]);
  const urls = Object.entries(config ?? {}).filter(
    ([key, value]) => key.endsWith("Url") && Boolean(value),
  );
  return JSON.stringify([
    urls.toSorted(([left], [right]) => left.localeCompare(right)),
    config?.clientAuth === "basic" ? "basic" : "body",
  ]);
}

/** The connection with a patch applied. The saved secret is dropped when it would be sent somewhere new. */
export async function patchedConnection(
  current: Connection,
  patch: ConnectionPatch,
  cipher: Cipher,
): Promise<Connection> {
  const providerConfig =
    patch.providerConfig === undefined ? current.providerConfig : patch.providerConfig;
  const isSameDestination =
    secretDestination(current.provider, providerConfig) ===
    secretDestination(current.provider, current.providerConfig);
  const keptSecret = isSameDestination ? current.clientSecretEnc : null;
  return {
    ...current,
    name: patch.name?.trim() ?? current.name,
    clientId: patch.clientId?.trim() ?? current.clientId,
    clientSecretEnc: patch.clientSecret
      ? await cipher.encrypt(patch.clientSecret.trim())
      : keptSecret,
    providerConfig,
    updatedAt: now(),
  };
}
