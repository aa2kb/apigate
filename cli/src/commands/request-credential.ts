import type { Operation } from "../api/operation.ts";
import { CliError, EXIT_CODES } from "../cli-error.ts";
import type { Context } from "../context.ts";
import { findToken } from "../find-token.ts";
import { flagText } from "../flags.ts";

const MISSING = {
  key: "No gateway key. Pass --key or set APIGATE_GATEWAY_KEY.",
  token:
    "Not signed in. Run `apigate login --token apt_…` (create a token in the console under Profile) or set APIGATE_TOKEN.",
};

function findGatewayKey({ config, flags, io }: Context): string | undefined {
  return flagText(flags, "key") ?? io.env.APIGATE_GATEWAY_KEY ?? config.gatewayKey;
}

/** The token or gateway key that an operation sends, or nothing for a public one. */
export function requestCredential(context: Context, { auth }: Operation): string | undefined {
  if (auth === "none") return undefined;
  const isGateway = auth === "gatewayKey";
  const credential = isGateway ? findGatewayKey(context) : findToken(context);
  if (!credential) {
    throw new CliError(isGateway ? MISSING.key : MISSING.token, { code: EXIT_CODES.notSignedIn });
  }
  return credential;
}
