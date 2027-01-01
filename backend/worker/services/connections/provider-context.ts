import type { Connection } from "../../../db/schema";
import type { Cipher } from "../../lib/crypto";
import { badRequest } from "../../lib/errors";
import { callbackUrl } from "../../lib/urls";
import type { ProviderContext } from "../../providers/types";

/** Decrypted provider context of a connection. */
export async function providerContext(
  connection: Pick<Connection, "clientId" | "clientSecretEnc" | "providerConfig" | "teamId" | "id">,
  cipher: Cipher,
  publicUrl: string,
): Promise<ProviderContext> {
  if (!connection.clientId || !connection.clientSecretEnc) {
    throw badRequest("Add the client ID and secret first");
  }
  return {
    clientId: connection.clientId,
    clientSecret: await cipher.decrypt(connection.clientSecretEnc),
    providerConfig: connection.providerConfig,
    redirectUri: callbackUrl(publicUrl, connection.teamId, connection.id),
  };
}
