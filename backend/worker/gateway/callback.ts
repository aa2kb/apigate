import type { Context } from "hono";

import { createDb } from "../../db/client";
import type { Db } from "../../db/client";
import { connectDoneUrl } from "../lib/connect-done-url";
import { isConnectionId } from "../lib/is-connection-id";
import { isId } from "../lib/is-id";
import { logFailure } from "../log-failure";
import { TokenEndpointError } from "../providers/token-endpoint-error";
import { readOnly } from "../read-only";
import { brandedLink, callbackBrand } from "../services/branding";
import { consumeState } from "../services/oauth-states/consume-state";
import { finishState } from "../services/oauth-states/finish-state";
import type { AppEnv } from "../types";
import { writePaused } from "../write-paused";
import { finishSignIn } from "./finish-sign-in";

const brandFailure = logFailure({ operation: "callback.brand", fallback: undefined });

type Started = { teamId: string; connectionId: string; userId: string; state: string };

/** Ends the sign-in. Returns what went wrong, or null when the connection is connected. */
async function signInProblem(c: Context<AppEnv>, db: Db, started: Started): Promise<string | null> {
  const { code, error, error_description: errorDescription } = c.req.query();
  if (error && errorDescription) return errorDescription;
  if (error) return error;
  if (!code) return "The provider didn't return an authorization code.";
  try {
    await finishSignIn(c.env, db, { ...started, code });
    await finishState(db, started.state, { result: "connected" });
    return null;
  } catch (error_) {
    return error_ instanceof TokenEndpointError
      ? `The provider refused the sign-in (${error_.detail}).`
      : "Couldn't finish the sign-in. Try again.";
  }
}

function idsInPath(c: Context<AppEnv>): { teamId: string; connectionId: string } | null {
  const { teamId = "", connectionId = "" } = c.req.param();
  return isId("tm", teamId) && isConnectionId(connectionId) ? { teamId, connectionId } : null;
}

/** GET /{teamId}/{connectionId}/api/callback — finishes the OAuth sign-in of a connection (an in_… id for connections that came from an endpoint). */
export async function handleCallback(c: Context<AppEnv>): Promise<Response> {
  if (readOnly(c.env)) return writePaused(c);
  const ids = idsInPath(c);
  if (!ids) return c.text("Not found", 404);
  const { teamId, connectionId } = ids;
  // Opened on any device: the link itself (the one-time state) is the proof. The page it lands on shows nothing about the connection.
  const { state } = c.req.query();
  const db = createDb(c.env);
  const started = state ? await consumeState(db, state, connectionId) : null;
  if (!started || !state) return c.redirect(connectDoneUrl(c.env, "waiting"), 302);
  // Branding is optional and must never interrupt a valid token exchange.
  const brand = await callbackBrand(db, teamId, connectionId).catch(brandFailure);
  const signIn = { teamId, connectionId, userId: started.userId, state };
  const problem = await signInProblem(c, db, signIn);
  if (problem !== null) await finishState(db, state, { result: "failed", error: problem });
  const page = connectDoneUrl(c.env, problem === null ? "connected" : "waiting");
  return c.redirect(brandedLink(page, brand), 302);
}
