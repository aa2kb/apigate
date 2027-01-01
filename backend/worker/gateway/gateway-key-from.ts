/** Gateway key from `Authorization: Bearer sgw_…` or `x-gateway-key`. */
export function gatewayKeyFrom(headers: Headers): string | null {
  const auth = headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  return bearer ?? headers.get("x-gateway-key");
}
