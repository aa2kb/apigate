import type { StaticProvider } from "./static-provider";

/** Sets the credential on the request headers; overwrites whatever the caller or a rule put there. */
export function signStatic(
  provider: StaticProvider,
  headers: Headers,
  credential: { username: string | null; secret: string; headerName: string | null },
): void {
  const { username, secret, headerName } = credential;
  if (provider === "api_key") headers.set(headerName ?? "x-api-key", secret);
  else if (provider === "bearer") headers.set("authorization", `Bearer ${secret}`);
  else {
    const bytes = new TextEncoder().encode(`${username ?? ""}:${secret}`);
    headers.set("authorization", `Basic ${btoa(String.fromCodePoint(...bytes))}`);
  }
}
