import type { Credential, Endpoint } from "../directory/snapshot";
import { getCipher } from "../lib/cipher";
import { MINUTE, now } from "../lib/time";
import type { StaticProvider } from "../providers/static-provider";
import type { OAuthProvider, ProviderContext } from "../providers/types";
import { providerContext } from "../services/connections/provider-context";
import type { Bindings } from "../types";
import type { Step } from "./refusal";
import type { Signer } from "./resolve-destination";
import type { TokenResult } from "./token-request";
import { tokenStub } from "./token-stub";

const MIN_TOKEN_VALIDITY = 5 * MINUTE;

/** The secret a call is signed with. */
export type PreparedCredential =
  | { kind: "none" }
  | {
      kind: "static";
      provider: StaticProvider;
      saved: { username: string | null; secret: string; headerName: string | null };
    }
  | {
      kind: "oauth";
      connectionId: string;
      provider: OAuthProvider;
      ctx: ProviderContext;
      accessToken: string;
    };

type Caller = { keyId: string; access: Endpoint["access"] };

async function readAccessToken(
  env: Bindings,
  connectionId: string,
  { keyId, access }: Caller,
): Promise<TokenResult> {
  if (!access || access.accessExpiresAt <= now() + MIN_TOKEN_VALIDITY) {
    return tokenStub(env, connectionId).getAccessToken(connectionId, {
      source: "gateway",
      gatewayKeyId: keyId,
      reason: "expiring",
    });
  }
  const cipher = await getCipher(env);
  return {
    ok: true,
    accessToken: await cipher.decrypt(access.accessTokenEnc),
    expiresAt: access.accessExpiresAt,
    refreshed: false,
  };
}

async function prepareOAuth(
  env: Bindings,
  { connection, provider }: { connection: Credential; provider: OAuthProvider },
  caller: Caller,
): Promise<Step<PreparedCredential>> {
  const token = await readAccessToken(env, connection.id, caller);
  if (!token.ok) {
    const { code, message } = token;
    return {
      ok: false,
      refusal: { status: code === "refresh_failed" ? 502 : 409, code, message },
    };
  }
  const ctx = await providerContext(connection, await getCipher(env), env.PUBLIC_URL);
  const { accessToken } = token;
  return {
    ok: true,
    value: { kind: "oauth", connectionId: connection.id, provider, ctx, accessToken },
  };
}

async function prepareStatic(
  env: Bindings,
  connection: Credential,
  provider: StaticProvider,
): Promise<Step<PreparedCredential>> {
  if (!connection.clientSecretEnc) {
    const message = "This connection has no saved credential";
    return { ok: false, refusal: { status: 409, code: "not_connected", message } };
  }
  const cipher = await getCipher(env);
  const saved = {
    username: connection.clientId,
    secret: await cipher.decrypt(connection.clientSecretEnc),
    headerName: connection.providerConfig?.headerName ?? null,
  };
  return { ok: true, value: { kind: "static", provider, saved } };
}

/** Decrypts what the call is signed with. An access token that is about to expire is refreshed first. */
export async function prepareCredential(
  env: Bindings,
  signer: Signer,
  caller: Caller,
): Promise<Step<PreparedCredential>> {
  if (signer.kind === "none") return { ok: true, value: signer };
  return signer.kind === "static"
    ? prepareStatic(env, signer.connection, signer.provider)
    : prepareOAuth(env, signer, caller);
}
