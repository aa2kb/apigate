import type { Db } from "../../db/client";
import { getCipher } from "../lib/cipher";
import { requirePresent } from "../lib/require-present";
import { logFailure } from "../log-failure";
import { getProvider } from "../providers/registry";
import type { AccountInfo } from "../providers/types";
import { recordAudit } from "../services/audit";
import { getConnection } from "../services/connections/get-connection";
import { providerContext } from "../services/connections/provider-context";
import { markConnected } from "../services/tokens/mark-connected";
import { saveTokens } from "../services/tokens/save-tokens";
import type { Bindings } from "../types";
import { tokenStub } from "./token-stub";

const accountFailure = logFailure({ operation: "callback.account", fallback: {} });

/** A sign-in that came back from the provider with an authorization code. */
export type SignIn = { teamId: string; connectionId: string; userId: string; code: string };

/** Exchanges the code for tokens and marks the connection as connected. */
export async function finishSignIn(
  env: Bindings,
  db: Db,
  { teamId, connectionId, userId, code }: SignIn,
): Promise<void> {
  const { connection } = await getConnection(db, teamId, connectionId);
  const provider = requirePresent(getProvider(connection.provider), "provider");
  const cipher = await getCipher(env);
  const ctx = await providerContext(connection, cipher, env.PUBLIC_URL);
  const tokens = await provider.exchangeCode(ctx, code);
  await saveTokens({ db, cipher }, connectionId, tokens);
  const account: AccountInfo =
    (await provider.describeAccount?.(ctx, tokens.accessToken).catch(accountFailure)) ?? {};
  await markConnected(db, connectionId, account);
  await tokenStub(env, connectionId).reset();
  await recordAudit(db, {
    teamId,
    actorUserId: userId,
    action: "connection.connected",
    targetId: connectionId,
    metadata: {
      connectionId,
      name: connection.name,
      account: account.email ?? account.name ?? null,
    },
  });
}
