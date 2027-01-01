import type { Mapping } from "../../schemas-identity";
import type { Candidate } from "./candidates";

/** A field of a user as read from a request. */
export type Value = Candidate & { value: string };

/** What a request says about its user, limited to the sources its rule trusts. */
export type RequestSources = {
  headers: Headers;
  query: URLSearchParams;
  body: unknown;
  jwt: unknown;
};

const LONGEST_VALUE = 160;
const UNSAFE_CHARACTER = /[\p{Cc}\p{Cf},]/u;
const CREDENTIAL_START = /^(?:bearer |basic |sgw_|sk-|eyJ|apg_|apt_|-----BEGIN)/i;
const PLACEHOLDER = /^(?:anonymous|unknown|none|null|undefined|guest)$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readPath(source: unknown, path: string): unknown {
  let value = source;
  for (const name of path.split(".")) {
    if (typeof value !== "object" || value === null || !Object.hasOwn(value, name)) return null;
    value = Reflect.get(value, name);
  }
  return value;
}

function readSource({ from, path }: Mapping, sources: RequestSources): unknown {
  if (from === "header") return sources.headers.get(path);
  if (from === "query") {
    const values = sources.query.getAll(path);
    return values.length === 1 ? values[0] : null;
  }
  return readPath(from === "jwt" ? sources.jwt : sources.body, path);
}

function isCleanText(value: string): boolean {
  return (
    value !== "" &&
    value === value.trim() &&
    value.length <= LONGEST_VALUE &&
    !UNSAFE_CHARACTER.test(value) &&
    !CREDENTIAL_START.test(value)
  );
}

/** Reads one field from a request. Returns null for a missing value and for one that is no safe name, ID or email. */
export function extractValue({ field, mapping }: Candidate, sources: RequestSources): Value | null {
  const found = readSource(mapping, sources);
  const value = field === "id" && Number.isSafeInteger(found) ? String(found) : found;
  if (typeof value !== "string" || !isCleanText(value)) return null;
  if (field === "id" && (/[\s@]/.test(value) || PLACEHOLDER.test(value))) return null;
  if (field === "email" && !EMAIL.test(value)) return null;
  return { field, mapping, value };
}
