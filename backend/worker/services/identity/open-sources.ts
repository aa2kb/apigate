import { parseJson } from "../../lib/parse-json";
import type { Rule } from "../../schemas-identity";
import { verifyClaims } from "../verify-claims";
import type { RequestSources } from "./extract-value";

const LONGEST_ADDRESS = 8192;
const LARGEST_BODY = 65_536;
const JSON_TYPE = /^application\/(?:[\w.+-]+\+)?json(?:;|$)/i;

/** A request with its body, when that was small enough to keep. */
export type Incoming = { request: Request; buffer: ArrayBuffer | null };

/** The sources of a request with the server that sent it, when the rule trusts that server. */
export type TrustedSources = RequestSources & { server: Rule["server"] | null };

function readBody({ request, buffer }: Incoming): unknown {
  if (buffer === null || buffer.byteLength > LARGEST_BODY) return undefined;
  if (!JSON_TYPE.test(request.headers.get("content-type") ?? "")) return undefined;
  return parseJson(new TextDecoder().decode(buffer));
}

/**
 * The parts of a request that the rule trusts: the verified claims, and the headers, query and body when the key
 * belongs to the trusted server. Null when the request can't be trusted.
 */
export async function openSources(
  rule: Rule,
  keyId: string,
  incoming: Incoming,
): Promise<TrustedSources | null> {
  const { request } = incoming;
  const server = rule.server?.keyId === keyId ? rule.server : null;
  const jwt = await verifyClaims(request, rule.jwt);
  if (rule.jwt ? !jwt : !server) return null;
  const readable = server !== null && request.url.length <= LONGEST_ADDRESS;
  return {
    server,
    jwt,
    headers: request.headers,
    query: new URLSearchParams(readable ? new URL(request.url).search : ""),
    body: server ? readBody(incoming) : undefined,
  };
}
