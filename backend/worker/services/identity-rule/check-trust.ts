import { badRequest } from "../../lib/errors";
import { importRsaKey } from "../../lib/import-rsa-key";
import type { Rule, Settings } from "../../schemas-identity";
import { isCredentialName } from "./is-credential-name";

type TokenTrust = NonNullable<Rule["jwt"]>;

function isPlainHttps(address: string): boolean {
  const url = new URL(address);
  const extras = [url.username, url.password, url.search, url.hash];
  return url.protocol === "https:" && extras.every((part) => part === "");
}

async function checkTokenTrust({ issuer, header, publicKey }: TokenTrust): Promise<void> {
  if (!isPlainHttps(issuer) || isCredentialName(header.replace(/-token$/i, ""))) {
    throw badRequest("Use an HTTPS issuer and separate identity header");
  }
  try {
    await importRsaKey(publicKey);
  } catch {
    throw badRequest("Provide a valid RSA public key of at least 2048 bits in SPKI PEM format");
  }
}

/** Checks what a rule trusts: the key of a server that opens this endpoint, and the issuer of identity tokens. */
export async function checkTrust(rule: Rule, keys: Settings["keys"]): Promise<void> {
  const { server, jwt } = rule;
  if (server && !keys.some((key) => key.id === server.keyId)) {
    throw badRequest("Select an active server key for this endpoint");
  }
  if (jwt) await checkTokenTrust(jwt);
}
