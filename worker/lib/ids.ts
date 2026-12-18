const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** Random lower-case alphanumeric string (URL-safe, unambiguous in paths). */
export function randomId(length = 16): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export type IdPrefix = "us" | "tm" | "ti" | "in" | "cn" | "gk" | "ev" | "td" | "at" | "pg" | "gw";

/** Prefixed id such as `tm_k3j…`. Team and integration ids appear in gateway URLs. */
export function newId(prefix: IdPrefix): string {
  return `${prefix}_${randomId(16)}`;
}

/** Opaque random secret, base64url-encoded (for OAuth state and gateway keys). */
export function randomSecret(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function fromBase64Url(value: string): Uint8Array {
  const b64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** True for ids this app issued with the given prefix. */
export function isId(prefix: IdPrefix, value: string): boolean {
  return new RegExp(`^${prefix}_[0-9a-z]{16}$`).test(value);
}

/** Connection ids are cn_…; connections migrated from an endpoint keep the endpoint's in_… id (docs/endpoints-and-authentication.md). */
export function isConnectionId(value: string): boolean {
  return isId("cn", value) || isId("in", value);
}

/** The original team hostname and legacy apex paths always use this gateway. */
export function defaultGatewayId(teamId: string): string {
  return `gw_${teamId.slice(3)}`;
}
