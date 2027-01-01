import { publicOrigin } from "./public-origin";

/** Origin of a team host with the scheme and port of the public URL ("http://127.0.0.1:5188" + "acme.localhost" -> "http://acme.localhost:5188"). */
export function hostOrigin(publicUrl: string, host: string): string {
  const url = new URL(publicOrigin(publicUrl));
  url.hostname = host;
  return publicOrigin(url.origin);
}
