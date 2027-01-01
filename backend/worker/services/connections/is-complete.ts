import type { Connection } from "../../../db/schema";
import { getProvider } from "../../providers/registry";
import { isStaticProvider, staticProblem } from "../../providers/static";

/** True when every required field of the provider is filled in. */
export function isComplete(
  connection: Pick<Connection, "provider" | "clientId" | "clientSecretEnc" | "providerConfig">,
): boolean {
  if (isStaticProvider(connection.provider)) return staticProblem(connection) === null;
  const provider = getProvider(connection.provider);
  if (!provider || !connection.clientId || !connection.clientSecretEnc) return false;
  return provider.fields
    .filter((field) => field.required && field.name.startsWith("config."))
    .every((field) => Boolean(connection.providerConfig?.[field.name.slice("config.".length)]));
}
