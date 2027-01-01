import { badRequest } from "../../lib/errors";
import type { Field, Mapping, Rule } from "../../schemas-identity";
import { isCredentialName } from "./is-credential-name";

const CREDENTIAL_KEY =
  /^(key|auth|sid|code|jwt|pin|otp|pwd|pass|access|url|hash|nonce|jti|aud|iss|exp|iat|nbf)$/i;
const CHANGING_NAME = /name|email|mail|phone/i;

function carriesCredentials(path: string, rule: Rule): boolean {
  return (
    isCredentialName(path) ||
    path.toLowerCase() === rule.jwt?.header.toLowerCase() ||
    CREDENTIAL_KEY.test(path.split(".").at(-1) ?? "")
  );
}

function isStableId({ from, path }: Mapping): boolean {
  return from === "jwt" ? path === "sub" : !CHANGING_NAME.test(path);
}

/** Checks one mapped field: never a credential, from a trusted source, and stable when it is the ID. */
export function checkField(rule: Rule, field: Field, mapping: Mapping): void {
  const { from, path } = mapping;
  if (carriesCredentials(path, rule)) {
    throw badRequest("Choose an identity field, never credentials");
  }
  const trust = from === "jwt" ? rule.jwt : rule.server;
  if (!trust) throw badRequest("Configure trust for each source");
  if (from === "jwt" && rule.fields.id?.from !== "jwt") {
    throw badRequest("Map the verified JWT subject as ID before other claims");
  }
  if (field === "id" && !isStableId(mapping)) {
    throw badRequest("Use a stable ID or verified JWT sub");
  }
}
