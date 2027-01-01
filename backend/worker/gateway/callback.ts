import type { Context } from "hono";

import { createDb } from "../../db/client";
import { getCipher } from "../lib/cipher";
import { isConnectionId, isId } from "../lib/ids";
import { connectDoneUrl } from "../lib/urls";
import { logFailure } from "../log-failure";
import { getProvider } from "../providers/registry";
import { TokenEndpointError } from "../providers/types";
import type { AccountInfo } from "../providers/types";
import { readOnly, writePaused } from "../read-only";
import { recordAudit } from "../services/audit";
import { brandedLink, callbackBrand } from "../services/branding";
import { getConnection, providerContext } from "../services/connections";
import { consumeState, finishState } from "../services/oauth-states";
import { markConnected, saveTokens } from "../services/tokens";
import type { AppEnv } from "../types";
import { tokenStub } from "./integration-token";

const accountFailure = logFailure({ operation: "callback.account", fallback: {} });
const brandFailure = logFailure({ operation: "callback.brand", fallback: undefined });

/** GET /{teamId}/{connectionId}/api/callback — finishes the OAuth sign-in of a connection (an in_… id for connections that came from an endpoint). */
export async function handleCallback(c: Context<AppEnv>): Promise<Response> {
  if (readOnly(c.env)) return writePaused(c);
  const teamId = c.req.param("teamId") ?? "";
  const connectionId = c.req.param("connectionId") ?? "";
  if (!isId("tm", teamId) || !isConnectionId(connectionId)) return c.text("Not found", 404);
  // Opened on any device: the link itself (the one-time state) is the proof. The page it lands on shows nothing about the connection.
  let brand: string | undefined;
  const done = (connected: boolean) =>
    c.redirect(brandedLink(connectDoneUrl(c.env, connected), brand), 302);
  const { code, state, error, error_description: errorDescription } = c.req.query();
  const db = createDb(c.env);
  const started = state ? await consumeState(db, state, connectionId) : null;
  if (!started || !state) return done(false);
  // Branding is optional and must never interrupt a valid token exchange.
  brand = await callbackBrand(db, teamId, connectionId).catch(brandFailure);
  const fail = async (message: string) => {
    await finishState(db, state, { result: "failed", error: message });
    return done(false);
  };
  if (error) return fail(errorDescription || error);
  if (!code) return fail("The provider didn't return an authorization code.");

  try {
    const { connection } = await getConnection(db, teamId, connectionId);
    const provider = getProvider(connection.provider)!;
    const cipher = await getCipher(c.env);
    const ctx = await providerContext(connection, cipher, c.env.PUBLIC_URL);
    const tokens = await provider.exchangeCode(ctx, code);
    await saveTokens(db, connectionId, tokens, cipher);
    const account: AccountInfo =
      (await provider.describeAccount?.(ctx, tokens.accessToken).catch(accountFailure)) ?? {};
    await markConnected(db, connectionId, account);
    await tokenStub(c.env, connectionId).reset();
    await recordAudit(db, {
      teamId,
      actorUserId: started.userId,
      action: "connection.connected",
      targetId: connectionId,
      metadata: {
        connectionId,
        name: connection.name,
        account: account.email ?? account.name ?? null,
      },
    });
    await finishState(db, state, { result: "connected" });
    return done(true);
  } catch (error_) {
    const message =
      error_ instanceof TokenEndpointError
        ? `The provider refused the sign-in (${error_.detail}).`
        : "Couldn't finish the sign-in. Try again.";
    return fail(message);
  }
}
