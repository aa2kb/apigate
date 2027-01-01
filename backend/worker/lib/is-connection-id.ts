import { isId } from "./is-id";

/** Connection ids are cn_…; connections migrated from an endpoint keep the endpoint's in_… id (docs/endpoints-and-authentication.md). */
export function isConnectionId(value: string): boolean {
  return isId("cn", value) || isId("in", value);
}
